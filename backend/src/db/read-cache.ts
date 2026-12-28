import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export interface CacheHealthSnapshot {
  enabled: boolean;
  database: 'sqlite';
  status: 'healthy' | 'degraded' | 'disabled';
  lastAppliedSequence: number;
  lag: number;
  lastSuccessfulSync: string | null;
  rebuildRequired: boolean;
  hits: number;
  misses: number;
  fallbacks: number;
  invalidations: number;
  avgHitLatencyMs: number;
}

export class ReadCacheManager {
  private db: DatabaseSync | null = null;
  private inFlight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;
  private fallbacks = 0;
  private invalidations = 0;
  private totalHitLatencyMs = 0;
  private rebuildRequired = false;
  private readonly cachePath: string;

  constructor(cachePath?: string) {
    this.cachePath =
      cachePath ||
      process.env.READ_CACHE_PATH ||
      (process.env.VITEST === 'true' ? ':memory:' : '/data/codepulse/cache/read-cache.sqlite');
  }

  isEnabled(): boolean {
    return process.env.READ_CACHE_ENABLED !== 'false';
  }

  private ensureDb(): DatabaseSync {
    if (this.db) return this.db;
    if (this.cachePath !== ':memory:') {
      const dir = path.dirname(this.cachePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    const db = new DatabaseSync(this.cachePath);
    if (this.cachePath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS cache_entries (
        cache_key TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        sequence_number INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_cache_entries_category_expires
        ON cache_entries(category, expires_at);
      CREATE TABLE IF NOT EXISTS cache_checkpoint (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_applied_sequence INTEGER NOT NULL DEFAULT 0,
        last_successful_sync TEXT,
        rebuild_required INTEGER NOT NULL DEFAULT 0
      );
      INSERT OR IGNORE INTO cache_checkpoint (id, last_applied_sequence, last_successful_sync, rebuild_required)
      VALUES (1, 0, NULL, 0);
    `);
    this.db = db;
    return db;
  }

  get<T>(key: string, now = Date.now()): T | null {
    if (!this.isEnabled()) return null;
    const t0 = performance.now();
    try {
      const db = this.ensureDb();
      const row = db
        .prepare(`SELECT payload_json, expires_at FROM cache_entries WHERE cache_key = ?`)
        .get(key) as { payload_json: string; expires_at: number } | undefined;
      if (!row || row.expires_at <= now) {
        this.misses++;
        return null;
      }
      this.hits++;
      this.totalHitLatencyMs += performance.now() - t0;
      return JSON.parse(row.payload_json) as T;
    } catch {
      this.fallbacks++;
      this.rebuildRequired = true;
      return null;
    }
  }

  set<T>(key: string, category: string, payload: T, ttlMs = 60_000, sequenceNumber = 0, now = Date.now()): void {
    if (!this.isEnabled()) return;
    try {
      const db = this.ensureDb();
      db.prepare(
        `INSERT INTO cache_entries (cache_key, category, payload_json, updated_at, expires_at, sequence_number)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           category = excluded.category,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at,
           expires_at = excluded.expires_at,
           sequence_number = MAX(cache_entries.sequence_number, excluded.sequence_number)`
      ).run(key, category, JSON.stringify(payload), now, now + ttlMs, sequenceNumber);
    } catch {
      this.fallbacks++;
      this.rebuildRequired = true;
    }
  }

  async readThrough<T>(
    key: string,
    category: string,
    ttlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      const fresh = await loader();
      this.set(key, category, fresh, ttlMs);
      return fresh;
    })();

    this.inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(key);
    }
  }

  invalidate(key: string): void {
    this.invalidations++;
    try {
      const db = this.ensureDb();
      db.prepare(`DELETE FROM cache_entries WHERE cache_key = ?`).run(key);
    } catch {
      this.rebuildRequired = true;
    }
  }

  invalidateCategory(category: string): void {
    this.invalidations++;
    try {
      const db = this.ensureDb();
      db.prepare(`DELETE FROM cache_entries WHERE category = ?`).run(category);
    } catch {
      this.rebuildRequired = true;
    }
  }

  advanceCheckpoint(sequenceNumber: number): boolean {
    try {
      const db = this.ensureDb();
      const row = db
        .prepare(`SELECT last_applied_sequence FROM cache_checkpoint WHERE id = 1`)
        .get() as { last_applied_sequence: number } | undefined;
      if (row && sequenceNumber <= row.last_applied_sequence) {
        return false;
      }
      db.prepare(
        `UPDATE cache_checkpoint SET last_applied_sequence = ?, last_successful_sync = ?, rebuild_required = 0 WHERE id = 1`
      ).run(sequenceNumber, new Date().toISOString());
      this.rebuildRequired = false;
      return true;
    } catch {
      this.rebuildRequired = true;
      return false;
    }
  }

  getHealth(authoritativeSequence?: number): CacheHealthSnapshot {
    if (!this.isEnabled()) {
      return {
        enabled: false,
        database: 'sqlite',
        status: 'disabled',
        lastAppliedSequence: 0,
        lag: 0,
        lastSuccessfulSync: null,
        rebuildRequired: false,
        hits: this.hits,
        misses: this.misses,
        fallbacks: this.fallbacks,
        invalidations: this.invalidations,
        avgHitLatencyMs: 0
      };
    }
    try {
      const db = this.ensureDb();
      const cp = db
        .prepare(`SELECT last_applied_sequence, last_successful_sync, rebuild_required FROM cache_checkpoint WHERE id = 1`)
        .get() as { last_applied_sequence: number; last_successful_sync: string | null; rebuild_required: number } | undefined;
      const seq = cp?.last_applied_sequence ?? 0;
      const lag = authoritativeSequence !== undefined ? Math.max(0, authoritativeSequence - seq) : 0;
      return {
        enabled: true,
        database: 'sqlite',
        status: this.rebuildRequired || cp?.rebuild_required ? 'degraded' : 'healthy',
        lastAppliedSequence: seq,
        lag,
        lastSuccessfulSync: cp?.last_successful_sync ?? null,
        rebuildRequired: Boolean(this.rebuildRequired || cp?.rebuild_required),
        hits: this.hits,
        misses: this.misses,
        fallbacks: this.fallbacks,
        invalidations: this.invalidations,
        avgHitLatencyMs: this.hits > 0 ? Number((this.totalHitLatencyMs / this.hits).toFixed(3)) : 0
      };
    } catch {
      return {
        enabled: true,
        database: 'sqlite',
        status: 'degraded',
        lastAppliedSequence: 0,
        lag: 0,
        lastSuccessfulSync: null,
        rebuildRequired: true,
        hits: this.hits,
        misses: this.misses,
        fallbacks: this.fallbacks,
        invalidations: this.invalidations,
        avgHitLatencyMs: 0
      };
    }
  }

  invalidateByPrefix(prefix: string): number {
    if (!this.isEnabled()) return 0;
    try {
      const db = this.ensureDb();
      const info = db.prepare(`DELETE FROM cache_entries WHERE cache_key LIKE ?`).run(`${prefix}%`);
      const changes = Number(info.changes ?? 0);
      this.invalidations += changes;
      return changes;
    } catch {
      return 0;
    }
  }

  invalidateAll(): void {
    if (!this.isEnabled()) return;
    try {
      const db = this.ensureDb();
      db.prepare(`DELETE FROM cache_entries`).run();
      this.invalidations++;
    } catch {
      // ignore
    }
  }

  pruneExpiredAndBounded(maxEntries = 10_000): number {
    if (!this.isEnabled()) return 0;
    try {
      const db = this.ensureDb();
      const now = Date.now();
      const expired = db.prepare(`DELETE FROM cache_entries WHERE expires_at <= ?`).run(now);
      let removed = Number(expired.changes ?? 0);
      const countRow = db.prepare(`SELECT COUNT(*) AS c FROM cache_entries`).get() as { c: number } | undefined;
      const total = Number(countRow?.c ?? 0);
      if (total > maxEntries) {
        const extra = db
          .prepare(
            `DELETE FROM cache_entries WHERE cache_key IN (
               SELECT cache_key FROM cache_entries ORDER BY updated_at ASC LIMIT ?
             )`
          )
          .run(total - maxEntries);
        removed += Number(extra.changes ?? 0);
      }
      return removed;
    } catch {
      return 0;
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const readCache = new ReadCacheManager();
