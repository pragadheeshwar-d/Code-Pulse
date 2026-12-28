import { monitorEventLoopDelay } from 'node:perf_hooks';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';

const elMonitor = monitorEventLoopDelay({ resolution: 20 });
elMonitor.enable();

const MAX_LATENCY_SAMPLES = 1000;
const requestLatenciesMs: number[] = [];
const dbQueryLatenciesMs: number[] = [];

export const runtimeCounters = {
  totalRequests: 0,
  serverErrors: 0,
  activeSyncJobs: 0,
  pendingSyncJobs: 0,
  completedSyncJobs: 0,
  failedSyncJobs: 0,
  recoveredSyncJobs: 0,
  dbTotalQueries: 0,
  dbReadQueries: 0,
  dbWriteQueries: 0,
  dbQueryErrors: 0,
  cacheMemoryHits: 0,
  cacheSqliteHits: 0,
  cacheMisses: 0,
  cacheEvictions: 0,
  cacheInvalidations: 0,
  cacheCoalesced: 0,
  cacheFillFailures: 0,
  skippedUnchangedSnapshots: 0,
  syncRequestsAccepted: 0,
  syncRequestsRejected: 0,
  syncCooldownRejections: 0,
  syncQuotaRejections: 0,
  syncDuplicateRequests: 0,
  syncJobDurationTotalMs: 0,
  syncJobDurationCount: 0,
  syncPlatformDurationTotalMs: 0,
  syncPlatformDurationCount: 0,
  syncPlatformSuccesses: 0,
  syncPlatformFailures: 0,
  syncRetries: 0,
  syncRateLimitResponses: 0,
  circuitBreakerTransitions: 0,
  staleWorkerRejections: 0,
  externalRequestsTotal: 0
};

const WRITE_SQL_RE = /^\s*(?:INSERT|UPDATE|DELETE|MERGE|ALTER|CREATE|DROP|TRUNCATE)\b/i;

export function recordDbQueryMetric(sql: string, durationMs: number, ok = true): void {
  runtimeCounters.dbTotalQueries++;
  if (WRITE_SQL_RE.test(sql)) {
    runtimeCounters.dbWriteQueries++;
  } else {
    runtimeCounters.dbReadQueries++;
  }
  if (!ok) {
    runtimeCounters.dbQueryErrors++;
  }
  if (dbQueryLatenciesMs.length >= MAX_LATENCY_SAMPLES) {
    dbQueryLatenciesMs.shift();
  }
  dbQueryLatenciesMs.push(durationMs);
}

export function recordRequestMetric(durationMs: number, statusCode: number): void {
  runtimeCounters.totalRequests++;
  if (statusCode >= 500) {
    runtimeCounters.serverErrors++;
  }
  if (requestLatenciesMs.length >= MAX_LATENCY_SAMPLES) {
    requestLatenciesMs.shift();
  }
  requestLatenciesMs.push(durationMs);
}

function computePercentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((pct / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

export function getRuntimeMetrics() {
  const mem = process.memoryUsage();
  const cpu = process.cpuUsage();
  const sortedLat = [...requestLatenciesMs].sort((a, b) => a - b);

  let dbPool: { totalCount: number; idleCount: number; waitingCount: number } | null = null;
  if (isPostgresEnabled()) {
    try {
      const pool = postgresAdapter.getPool();
      dbPool = {
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount
      };
    } catch {
      dbPool = null;
    }
  }

  return {
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: {
      rss: Number((mem.rss / 1024 / 1024).toFixed(2)),
      heapUsed: Number((mem.heapUsed / 1024 / 1024).toFixed(2)),
      heapTotal: Number((mem.heapTotal / 1024 / 1024).toFixed(2)),
      external: Number((mem.external / 1024 / 1024).toFixed(2))
    },
    cpuMicros: {
      user: cpu.user,
      system: cpu.system
    },
    eventLoopDelayMs: {
      mean: Number((elMonitor.mean / 1e6).toFixed(2)),
      p95: Number((elMonitor.percentile(95) / 1e6).toFixed(2)),
      max: Number((elMonitor.max / 1e6).toFixed(2))
    },
    dbPool,
    http: {
      totalRequests: runtimeCounters.totalRequests,
      serverErrors: runtimeCounters.serverErrors,
      sampleCount: sortedLat.length,
      p50Ms: computePercentile(sortedLat, 50),
      p95Ms: computePercentile(sortedLat, 95),
      p99Ms: computePercentile(sortedLat, 99)
    },
    sync: {
      activeJobs: runtimeCounters.activeSyncJobs,
      pendingJobs: runtimeCounters.pendingSyncJobs,
      completedJobs: runtimeCounters.completedSyncJobs,
      failedJobs: runtimeCounters.failedSyncJobs,
      recoveredJobs: runtimeCounters.recoveredSyncJobs,
      requestsAccepted: runtimeCounters.syncRequestsAccepted,
      requestsRejected: runtimeCounters.syncRequestsRejected,
      cooldownRejections: runtimeCounters.syncCooldownRejections,
      quotaRejections: runtimeCounters.syncQuotaRejections,
      duplicateRequests: runtimeCounters.syncDuplicateRequests,
      avgJobDurationMs: runtimeCounters.syncJobDurationCount > 0
        ? Number((runtimeCounters.syncJobDurationTotalMs / runtimeCounters.syncJobDurationCount).toFixed(2))
        : 0,
      avgPlatformDurationMs: runtimeCounters.syncPlatformDurationCount > 0
        ? Number((runtimeCounters.syncPlatformDurationTotalMs / runtimeCounters.syncPlatformDurationCount).toFixed(2))
        : 0,
      platformSuccesses: runtimeCounters.syncPlatformSuccesses,
      platformFailures: runtimeCounters.syncPlatformFailures,
      retries: runtimeCounters.syncRetries,
      rateLimitResponses: runtimeCounters.syncRateLimitResponses,
      circuitBreakerTransitions: runtimeCounters.circuitBreakerTransitions,
      staleWorkerRejections: runtimeCounters.staleWorkerRejections,
      externalRequestsTotal: runtimeCounters.externalRequestsTotal
    },
    database: {
      totalQueries: runtimeCounters.dbTotalQueries,
      readQueries: runtimeCounters.dbReadQueries,
      writeQueries: runtimeCounters.dbWriteQueries,
      queryErrors: runtimeCounters.dbQueryErrors,
      skippedUnchangedSnapshots: runtimeCounters.skippedUnchangedSnapshots,
      p50Ms: computePercentile([...dbQueryLatenciesMs].sort((a, b) => a - b), 50),
      p95Ms: computePercentile([...dbQueryLatenciesMs].sort((a, b) => a - b), 95)
    },
    cache: {
      memoryHits: runtimeCounters.cacheMemoryHits,
      sqliteHits: runtimeCounters.cacheSqliteHits,
      misses: runtimeCounters.cacheMisses,
      evictions: runtimeCounters.cacheEvictions,
      invalidations: runtimeCounters.cacheInvalidations,
      coalesced: runtimeCounters.cacheCoalesced,
      fillFailures: runtimeCounters.cacheFillFailures
    }
  };
}

const REDACTED_KEYS = new Set(['password', 'token', 'secret', 'authorization', 'cookie', 'database_url', 'databaseUrl']);

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const safeMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    safeMeta[k] = REDACTED_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeMeta
  });
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}
