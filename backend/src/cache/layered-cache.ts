import type { PoolClient } from 'pg';
import { readCache } from '../db/read-cache.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import { runtimeCounters } from '../utils/runtimeMetrics.js';
import { CACHE_SCHEMA_VERSION, getCachePolicy } from './cache-policy.js';

interface MemoryCacheEntry<T> {
  value: T;
  bytes: number;
  expiresAt: number;
  category: string;
}

export class LayeredCacheService {
  private memory = new Map<string, MemoryCacheEntry<unknown>>();
  private memoryBytes = 0;
  private inFlight = new Map<string, Promise<unknown>>();
  private localVersionCache = new Map<string, { version: number; fetchedAt: number }>();
  private cleanupTimer: NodeJS.Timeout | null = null;

  private readonly maxEntries = Math.max(50, Number(process.env.CACHE_MEMORY_MAX_ENTRIES || 5000));
  private readonly maxBytes = Math.max(1, Number(process.env.CACHE_MEMORY_MAX_MB || 64)) * 1024 * 1024;
  private readonly maxDiskBytes = Math.max(1, Number(process.env.CACHE_DISK_MAX_MB || 256)) * 1024 * 1024;

  isEnabled(): boolean {
    return process.env.CACHE_ENABLED !== 'false';
  }

  startCleanupLoop(intervalSeconds = Number(process.env.CACHE_CLEANUP_INTERVAL_SECONDS || 300)): void {
    if (this.cleanupTimer || intervalSeconds <= 0) return;
    this.cleanupTimer = setInterval(() => {
      this.pruneExpired();
    }, intervalSeconds * 1000);
    this.cleanupTimer.unref();
  }

  stopCleanupLoop(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  buildKey(parts: {
    scope: string;
    scopeId: string;
    resource: string;
    version?: number;
    params?: string;
  }): string {
    const v = parts.version ?? 1;
    const suffix = parts.params ? `:${parts.params}` : '';
    return `${CACHE_SCHEMA_VERSION}:${parts.scope}:${parts.scopeId}:${parts.resource}:v${v}${suffix}`;
  }

  private evictIfNeeded(incomingBytes: number): void {
    while (
      this.memory.size > 0 &&
      (this.memory.size >= this.maxEntries || this.memoryBytes + incomingBytes > this.maxBytes)
    ) {
      const oldestKey = this.memory.keys().next().value;
      if (!oldestKey) break;
      const old = this.memory.get(oldestKey);
      this.memory.delete(oldestKey);
      if (old) this.memoryBytes = Math.max(0, this.memoryBytes - old.bytes);
      runtimeCounters.cacheEvictions++;
    }
  }

  getMemory<T>(key: string, now = Date.now()): T | null {
    if (!this.isEnabled()) return null;
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.memory.delete(key);
      this.memoryBytes = Math.max(0, this.memoryBytes - entry.bytes);
      return null;
    }
    // LRU touch
    this.memory.delete(key);
    this.memory.set(key, entry);
    runtimeCounters.cacheMemoryHits++;
    return entry.value as T;
  }

  setMemory<T>(key: string, category: string, value: T, ttlMs: number, now = Date.now()): void {
    if (!this.isEnabled()) return;
    const serialized = JSON.stringify(value);
    const bytes = Buffer.byteLength(serialized, 'utf8');
    if (bytes > this.maxBytes) return;

    const existing = this.memory.get(key);
    if (existing) {
      this.memory.delete(key);
      this.memoryBytes = Math.max(0, this.memoryBytes - existing.bytes);
    }

    this.evictIfNeeded(bytes);
    this.memory.set(key, {
      value,
      bytes,
      expiresAt: now + ttlMs,
      category
    });
    this.memoryBytes += bytes;
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [k, v] of this.memory.entries()) {
      if (v.expiresAt <= now) {
        this.memory.delete(k);
        this.memoryBytes = Math.max(0, this.memoryBytes - v.bytes);
        removed++;
      }
    }
    return removed;
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const [k, v] of this.memory.entries()) {
      if (k.startsWith(prefix)) {
        this.memory.delete(k);
        this.memoryBytes = Math.max(0, this.memoryBytes - v.bytes);
        removed++;
      }
    }
    readCache.invalidateByPrefix(prefix);
    runtimeCounters.cacheInvalidations += Math.max(1, removed);
    return removed;
  }

  clearAll(): void {
    this.memory.clear();
    this.memoryBytes = 0;
    this.localVersionCache.clear();
    readCache.invalidateAll();
  }

  async getScopeVersion(scopeKey: string): Promise<number> {
    if (!isPostgresEnabled()) return 1;
    const cached = this.localVersionCache.get(scopeKey);
    if (cached && Date.now() - cached.fetchedAt < 5000) {
      return cached.version;
    }
    try {
      const res = await postgresAdapter.query<{ version: string | number }>(
        `SELECT version FROM cache_versions WHERE scope_key = $1`,
        [scopeKey]
      );
      const version = res.rows[0] ? Number(res.rows[0].version) : 1;
      this.localVersionCache.set(scopeKey, { version, fetchedAt: Date.now() });
      return version;
    } catch {
      return cached?.version ?? 1;
    }
  }

  async bumpScopeVersion(scopeKey: string, client?: PoolClient): Promise<number> {
    this.localVersionCache.delete(scopeKey);
    this.invalidatePrefix(`${CACHE_SCHEMA_VERSION}:${scopeKey}`);
    if (!isPostgresEnabled()) return 1;
    try {
      const sql = `
        INSERT INTO cache_versions (scope_key, version, updated_at)
        VALUES ($1, 2, NOW())
        ON CONFLICT (scope_key) DO UPDATE SET
          version = cache_versions.version + 1,
          updated_at = NOW()
        RETURNING version
      `;
      const res = client
        ? await client.query<{ version: string | number }>(sql, [scopeKey])
        : await postgresAdapter.query<{ version: string | number }>(sql, [scopeKey]);
      const nextVer = res.rows[0] ? Number(res.rows[0].version) : 2;
      this.localVersionCache.set(scopeKey, { version: nextVer, fetchedAt: Date.now() });
      return nextVer;
    } catch {
      return 1;
    }
  }

  async readThrough<T>(opts: {
    resource: string;
    scope: string;
    scopeId: string;
    params?: string;
    loader: () => Promise<T>;
  }): Promise<{ data: T; cacheHit: 'memory' | 'sqlite' | 'miss'; cachedAt: string }> {
    const policy = getCachePolicy(opts.resource);
    const scopeKey = `${opts.scope}:${opts.scopeId}`;
    const version = await this.getScopeVersion(scopeKey);
    const key = this.buildKey({
      scope: opts.scope,
      scopeId: opts.scopeId,
      resource: opts.resource,
      version,
      params: opts.params
    });

    if (this.isEnabled() && policy.backendCacheEligible) {
      const memHit = this.getMemory<T>(key);
      if (memHit !== null) {
        return { data: memHit, cacheHit: 'memory', cachedAt: new Date().toISOString() };
      }

      const sqliteHit = readCache.get<T>(key);
      if (sqliteHit !== null) {
        runtimeCounters.cacheSqliteHits++;
        this.setMemory(key, opts.resource, sqliteHit, policy.ttlMs);
        return { data: sqliteHit, cacheHit: 'sqlite', cachedAt: new Date().toISOString() };
      }
    }

    const existingInFlight = this.inFlight.get(key);
    if (existingInFlight) {
      runtimeCounters.cacheCoalesced++;
      const data = (await existingInFlight) as T;
      return { data, cacheHit: 'miss', cachedAt: new Date().toISOString() };
    }

    runtimeCounters.cacheMisses++;
    const p = (async () => {
      try {
        const fresh = await opts.loader();
        if (this.isEnabled() && policy.backendCacheEligible) {
          this.setMemory(key, opts.resource, fresh, policy.ttlMs);
          readCache.set(key, opts.resource, fresh, policy.ttlMs, version);
        }
        return fresh;
      } catch (err) {
        runtimeCounters.cacheFillFailures++;
        throw err;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, p);
    const data = await p;
    return { data, cacheHit: 'miss', cachedAt: new Date().toISOString() };
  }

  getStats() {
    return {
      enabled: this.isEnabled(),
      memoryEntries: this.memory.size,
      maxEntries: this.maxEntries,
      memoryBytes: this.memoryBytes,
      maxBytes: this.maxBytes,
      maxDiskBytes: this.maxDiskBytes,
      inFlightCount: this.inFlight.size,
      sqlite: readCache.getHealth()
    };
  }
}

export const layeredCache = new LayeredCacheService();
