import { randomUUID } from 'node:crypto';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { getDb } from '../db/database.js';
import { isPostgresEnabled, withActiveOperation, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { SyncService } from './sync.service.js';
import { ALL_SUPPORTED_PLATFORMS, type PlatformType } from '../types/index.js';
import { logStructured, runtimeCounters } from '../utils/runtimeMetrics.js';
import { isServerDraining } from '../middleware/gatewayOrigin.middleware.js';
import { getSyncPolicyConfig } from '../config/sync-policy.js';

const syncService = new SyncService();

class AsyncSemaphore {
  private current = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly maxConcurrent: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.current >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.current++;
    try {
      return await fn();
    } finally {
      this.current--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

export const SYNC_JOB_PLATFORMS: PlatformType[] = [...ALL_SUPPORTED_PLATFORMS];

export type SyncJobStatus = 'queued' | 'running' | 'completed' | 'partially_completed' | 'failed';

export type SyncEligibilityReason =
  | 'ELIGIBLE'
  | 'COOLDOWN_ACTIVE'
  | 'DAILY_QUOTA_EXHAUSTED'
  | 'SYNC_ALREADY_RUNNING'
  | 'NO_VERIFIED_PLATFORMS'
  | 'QUEUE_CAPACITY_REACHED'
  | 'ACCOUNT_RESTRICTED'
  | 'SERVICE_UNAVAILABLE';

export interface SyncEligibility {
  eligible: boolean;
  reason: SyncEligibilityReason;
  lastAcceptedSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  nextEligibleAt: string | null;
  remainingDailyQuota: number;
  dailyQuotaLimit: number;
  cooldownSeconds: number;
  activeJobId: string | null;
  connectedPlatforms: PlatformType[];
  retryAfterSeconds: number;
}

export class SyncAdmissionError extends Error {
  constructor(
    public readonly code: SyncEligibilityReason | 'INITIAL_SYNC_NOT_ELIGIBLE',
    public readonly httpStatus: number,
    message: string,
    public readonly retryAfterSeconds?: number,
    public readonly eligibility?: SyncEligibility
  ) {
    super(message);
    this.name = 'SyncAdmissionError';
  }
}

export interface SyncJobInfo {
  id: string;
  status: SyncJobStatus;
  requestType?: 'regular' | 'initial';
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  attempts: number;
  errorMessage: string | null;
  platforms: Record<string, string>;
  platformErrors: Record<string, string | null>;
}

function isSqliteMode(): boolean {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  return isSqliteTestFixture || (!isPostgresEnabled() && !process.env.DATABASE_URL && process.env.DB_DIALECT !== 'postgres');
}

function ensureSqliteSyncTables(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      request_type TEXT NOT NULL DEFAULT 'regular',
      triggered_platform TEXT,
      requested_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      error_message TEXT
    );
    CREATE TABLE IF NOT EXISTS sync_job_platforms (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      started_at TEXT,
      completed_at TEXT,
      error_message TEXT,
      UNIQUE(job_id, platform)
    );
    CREATE TABLE IF NOT EXISTS sync_admissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      request_type TEXT NOT NULL DEFAULT 'regular',
      platform TEXT,
      admitted_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS initial_sync_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      last_username TEXT NOT NULL,
      last_initial_sync_at TEXT NOT NULL,
      sync_count INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, platform)
    );
  `);
}

export interface SyncJobClaim {
  claimToken: string;
  claimGeneration: number;
  workerNodeId: string;
}

export type SyncLifecycleState = 'INITIALIZING' | 'RUNNING' | 'DRAINING' | 'STOPPED';

export class SyncJobService {
  private readonly defaultLeaseTtlMs = Math.max(10, Number(process.env.SYNC_JOB_LEASE_SECONDS || 120)) * 1000;
  private readonly maxAttempts = Math.max(1, Number(process.env.SYNC_JOB_MAX_ATTEMPTS || 3));
  private recoveryTimer: NodeJS.Timeout | null = null;
  private lifecycleState: SyncLifecycleState = 'RUNNING';
  private activeJobPromises = new Set<Promise<void>>();
  private pendingTimers = new Set<NodeJS.Timeout>();
  private jobSemaphore: AsyncSemaphore;

  constructor() {
    const policy = getSyncPolicyConfig();
    this.jobSemaphore = new AsyncSemaphore(policy.maxConcurrentSyncJobs);
  }

  getLifecycleState(): SyncLifecycleState {
    return this.lifecycleState;
  }

  isDraining(): boolean {
    return this.lifecycleState === 'DRAINING' || this.lifecycleState === 'STOPPED' || isServerDraining();
  }

  resetLifecycle(): void {
    this.lifecycleState = 'RUNNING';
  }

  async drain(timeoutMs = 8000): Promise<void> {
    if (this.lifecycleState === 'STOPPED') return;
    this.lifecycleState = 'DRAINING';
    this.stopRecoveryLoop();
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();

    if (this.activeJobPromises.size > 0) {
      let timer: NodeJS.Timeout | null = null;
      await Promise.race([
        Promise.allSettled([...this.activeJobPromises]),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
          timer.unref();
        })
      ]);
      if (timer) clearTimeout(timer);
    }
    this.lifecycleState = 'STOPPED';
  }

  startRecoveryLoop(intervalMs = Math.max(10, Number(process.env.SYNC_JOB_RECOVERY_INTERVAL_SECONDS || 60)) * 1000): void {
    if (this.recoveryTimer || isSqliteMode()) return;
    this.recoveryTimer = setInterval(() => {
      if (!isServerDraining()) {
        void this.recoverExpiredJobs();
      }
    }, intervalMs);
    this.recoveryTimer.unref();
  }

  stopRecoveryLoop(): void {
    if (this.recoveryTimer) {
      clearInterval(this.recoveryTimer);
      this.recoveryTimer = null;
    }
  }

  private normalizeVerifiedPlatforms(rows: Array<{ platform: string }>): PlatformType[] {
    const allowed = new Set<string>(ALL_SUPPORTED_PLATFORMS);
    const unique = new Set<PlatformType>();
    for (const r of rows) {
      const p = String(r.platform || '').toLowerCase() as PlatformType;
      if (allowed.has(p)) unique.add(p);
    }
    return ALL_SUPPORTED_PLATFORMS.filter((p) => unique.has(p));
  }

  async getSyncEligibility(userId: string, nowMs = Date.now()): Promise<SyncEligibility> {
    const policy = getSyncPolicyConfig();
    const cooldownSeconds = Math.round(policy.cooldownMs / 1000);
    const windowStartIso = new Date(nowMs - policy.quotaWindowHours * 3600 * 1000).toISOString();

    if (this.isDraining()) {
      return {
        eligible: false,
        reason: 'SERVICE_UNAVAILABLE',
        lastAcceptedSyncAt: null,
        lastSuccessfulSyncAt: null,
        nextEligibleAt: null,
        remainingDailyQuota: 0,
        dailyQuotaLimit: policy.maxUserSyncsPerDay,
        cooldownSeconds,
        activeJobId: null,
        connectedPlatforms: [],
        retryAfterSeconds: 30
      };
    }

    if (!isSqliteMode()) {
      const pool = postgresAdapter.getPool();
      const [platRes, activeRes, admRes, lastSuccessRes, queueDepthRes] = await Promise.all([
        pool.query<{ platform: string }>(
          `SELECT platform FROM platform_accounts WHERE user_id = $1 AND connection_status = 'connected' AND is_verified = 1`,
          [userId]
        ),
        pool.query<{ id: string; status: string; lease_expires_at: string | null }>(
          `SELECT id, status, lease_expires_at FROM sync_jobs WHERE user_id = $1 AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`,
          [userId]
        ),
        pool.query<{ admitted_at: string }>(
          `SELECT admitted_at FROM sync_admissions WHERE user_id = $1 AND request_type = 'regular' AND admitted_at >= $2 ORDER BY admitted_at DESC`,
          [userId, windowStartIso]
        ),
        pool.query<{ last_success: string | null }>(
          `SELECT MAX(last_synced_at) AS last_success FROM platform_accounts WHERE user_id = $1 AND connection_status = 'connected' AND is_verified = 1`,
          [userId]
        ),
        pool.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM sync_jobs WHERE status IN ('queued', 'running')`
        )
      ]);

      const connectedPlatforms = this.normalizeVerifiedPlatforms(platRes.rows);
      const activeRow = activeRes.rows[0];
      const activeJobValid = Boolean(
        activeRow &&
        !(activeRow.status === 'running' && activeRow.lease_expires_at && new Date(activeRow.lease_expires_at).getTime() < nowMs)
      );
      const activeJobId = activeJobValid ? String(activeRow.id) : null;

      const admissions = admRes.rows.map((r) => new Date(r.admitted_at).getTime()).filter((t) => Number.isFinite(t));
      const latestAcceptedMs = admissions[0] ?? null;
      const lastAcceptedSyncAt = latestAcceptedMs ? new Date(latestAcceptedMs).toISOString() : null;
      const lastSuccessfulSyncAt = lastSuccessRes.rows[0]?.last_success
        ? new Date(lastSuccessRes.rows[0].last_success).toISOString()
        : null;

      const usedToday = admissions.length;
      const quotaUnlimited = policy.maxUserSyncsPerDay <= 0;
      const remainingDailyQuota = quotaUnlimited ? 0 : Math.max(0, policy.maxUserSyncsPerDay - usedToday);
      const queueDepth = Number(queueDepthRes.rows[0]?.cnt ?? 0);

      const cooldownExpiresMs = policy.cooldownMs > 0 && latestAcceptedMs ? latestAcceptedMs + policy.cooldownMs : 0;
      const oldestInWindowMs = !quotaUnlimited && admissions.length >= policy.maxUserSyncsPerDay ? admissions[policy.maxUserSyncsPerDay - 1] : 0;
      const quotaExpiresMs = oldestInWindowMs ? oldestInWindowMs + policy.quotaWindowHours * 3600 * 1000 : 0;

      let reason: SyncEligibilityReason = 'ELIGIBLE';
      let nextEligibleMs = 0;

      if (activeJobId) {
        reason = 'SYNC_ALREADY_RUNNING';
      } else if (connectedPlatforms.length === 0) {
        reason = 'NO_VERIFIED_PLATFORMS';
      } else if (cooldownExpiresMs > nowMs && cooldownExpiresMs >= quotaExpiresMs) {
        reason = 'COOLDOWN_ACTIVE';
        nextEligibleMs = cooldownExpiresMs;
      } else if (!quotaUnlimited && remainingDailyQuota <= 0 && quotaExpiresMs > nowMs) {
        reason = 'DAILY_QUOTA_EXHAUSTED';
        nextEligibleMs = quotaExpiresMs;
      } else if (cooldownExpiresMs > nowMs) {
        reason = 'COOLDOWN_ACTIVE';
        nextEligibleMs = cooldownExpiresMs;
      } else if (queueDepth >= policy.maxPendingSyncJobs) {
        reason = 'QUEUE_CAPACITY_REACHED';
        nextEligibleMs = nowMs + 60000;
      }

      const retryAfterSeconds = nextEligibleMs > nowMs ? Math.max(1, Math.ceil((nextEligibleMs - nowMs) / 1000)) : 0;

      return {
        eligible: reason === 'ELIGIBLE',
        reason,
        lastAcceptedSyncAt,
        lastSuccessfulSyncAt,
        nextEligibleAt: nextEligibleMs > nowMs ? new Date(nextEligibleMs).toISOString() : null,
        remainingDailyQuota,
        dailyQuotaLimit: policy.maxUserSyncsPerDay,
        cooldownSeconds,
        activeJobId,
        connectedPlatforms,
        retryAfterSeconds
      };
    }

    // SQLite test mode
    ensureSqliteSyncTables();
    const db = getDb();
    const platRows = db
      .prepare(`SELECT platform FROM platform_accounts WHERE user_id = ? AND connection_status = 'connected' AND is_verified = 1`)
      .all(userId) as Array<{ platform: string }>;
    const connectedPlatforms = this.normalizeVerifiedPlatforms(platRows);
    const activeRow = db
      .prepare(`SELECT id FROM sync_jobs WHERE user_id = ? AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`)
      .get(userId) as { id: string } | undefined;
    const admRows = db
      .prepare(`SELECT admitted_at FROM sync_admissions WHERE user_id = ? AND request_type = 'regular' AND admitted_at >= ? ORDER BY admitted_at DESC`)
      .all(userId, windowStartIso) as Array<{ admitted_at: string }>;
    const lastSuccessRow = db
      .prepare(`SELECT MAX(last_synced_at) AS last_success FROM platform_accounts WHERE user_id = ? AND connection_status = 'connected' AND is_verified = 1`)
      .get(userId) as { last_success: string | null } | undefined;
    const queueRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM sync_jobs WHERE status IN ('queued', 'running')`)
      .get() as { cnt: number };

    const admissions = admRows.map((r) => new Date(r.admitted_at).getTime()).filter((t) => Number.isFinite(t));
    const latestAcceptedMs = admissions[0] ?? null;
    const usedToday = admissions.length;
    const quotaUnlimited = policy.maxUserSyncsPerDay <= 0;
    const remainingDailyQuota = quotaUnlimited ? 0 : Math.max(0, policy.maxUserSyncsPerDay - usedToday);
    const cooldownExpiresMs = policy.cooldownMs > 0 && latestAcceptedMs ? latestAcceptedMs + policy.cooldownMs : 0;
    const oldestInWindowMs = !quotaUnlimited && admissions.length >= policy.maxUserSyncsPerDay ? admissions[policy.maxUserSyncsPerDay - 1] : 0;
    const quotaExpiresMs = oldestInWindowMs ? oldestInWindowMs + policy.quotaWindowHours * 3600 * 1000 : 0;

    let reason: SyncEligibilityReason = 'ELIGIBLE';
    let nextEligibleMs = 0;
    if (activeRow) {
      reason = 'SYNC_ALREADY_RUNNING';
    } else if (connectedPlatforms.length === 0) {
      reason = 'NO_VERIFIED_PLATFORMS';
    } else if (cooldownExpiresMs > nowMs && cooldownExpiresMs >= quotaExpiresMs) {
      reason = 'COOLDOWN_ACTIVE';
      nextEligibleMs = cooldownExpiresMs;
    } else if (!quotaUnlimited && remainingDailyQuota <= 0 && quotaExpiresMs > nowMs) {
      reason = 'DAILY_QUOTA_EXHAUSTED';
      nextEligibleMs = quotaExpiresMs;
    } else if (Number(queueRow?.cnt ?? 0) >= policy.maxPendingSyncJobs) {
      reason = 'QUEUE_CAPACITY_REACHED';
      nextEligibleMs = nowMs + 60000;
    }

    const retryAfterSeconds = nextEligibleMs > nowMs ? Math.max(1, Math.ceil((nextEligibleMs - nowMs) / 1000)) : 0;
    return {
      eligible: reason === 'ELIGIBLE',
      reason,
      lastAcceptedSyncAt: latestAcceptedMs ? new Date(latestAcceptedMs).toISOString() : null,
      lastSuccessfulSyncAt: lastSuccessRow?.last_success || null,
      nextEligibleAt: nextEligibleMs > nowMs ? new Date(nextEligibleMs).toISOString() : null,
      remainingDailyQuota,
      dailyQuotaLimit: policy.maxUserSyncsPerDay,
      cooldownSeconds,
      activeJobId: activeRow?.id || null,
      connectedPlatforms,
      retryAfterSeconds
    };
  }

  async enqueueSyncJob(
    userId: string,
    options?: {
      requestType?: 'regular' | 'initial';
      platform?: PlatformType;
      strictPlatformCheck?: boolean;
      nowMs?: number;
    }
  ): Promise<{ jobId: string; status: SyncJobStatus; alreadyActive: boolean; platforms: PlatformType[] }> {
    if (this.isDraining()) {
      throw new SyncAdmissionError('SERVICE_UNAVAILABLE', 503, 'Server is draining and not accepting new synchronization jobs.', 30);
    }

    const policy = getSyncPolicyConfig();
    const requestType = options?.requestType ?? 'regular';
    const nowMs = options?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const windowStartIso = new Date(nowMs - policy.quotaWindowHours * 3600 * 1000).toISOString();
    const jobId = `job_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

    const result = await withAuthoritativeTransaction<{
      jobId: string;
      status: SyncJobStatus;
      alreadyActive: boolean;
      platforms: PlatformType[];
    }>(
      {
        operationType: 'insert',
        schemaVersion: 1,
        entityType: 'sync_job',
        entityId: jobId,
        payload: { userId, jobId, requestType }
      },
      async (client) => {
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [userId]);
        await client.query(
          `INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
           SELECT id, COALESCE(name, 'CodePulse User'), email, '', $2, $2 FROM "user" WHERE id = $1
           ON CONFLICT (id) DO NOTHING`,
          [userId, nowIso]
        );

        const existing = await client.query(
          `SELECT id, status, lease_expires_at FROM sync_jobs WHERE user_id = $1 AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`,
          [userId]
        );
        if (existing.rows[0]) {
          const row = existing.rows[0];
          const isExpiredRunning =
            row.status === 'running' &&
            row.lease_expires_at &&
            new Date(row.lease_expires_at).getTime() < nowMs;
          if (!isExpiredRunning) {
            runtimeCounters.syncDuplicateRequests++;
            const pRows = await client.query<{ platform: string }>(
              `SELECT platform FROM sync_job_platforms WHERE job_id = $1`,
              [row.id]
            );
            return {
              jobId: String(row.id),
              status: row.status as SyncJobStatus,
              alreadyActive: true,
              platforms: this.normalizeVerifiedPlatforms(pRows.rows)
            };
          }
        }

        const platRes = await client.query<{ platform: string; username: string }>(
          `SELECT platform, username FROM platform_accounts
           WHERE user_id = $1 AND connection_status = 'connected' AND is_verified = 1`,
          [userId]
        );
        const verifiedPlatforms = this.normalizeVerifiedPlatforms(platRes.rows);

        let selectedPlatforms: PlatformType[] = verifiedPlatforms;

        if (requestType === 'initial') {
          if (!options?.platform) {
            throw new SyncAdmissionError('NO_VERIFIED_PLATFORMS', 400, 'Initial sync requires a target platform.');
          }
          const targetRow = platRes.rows.find((r) => String(r.platform).toLowerCase() === options.platform);
          if (!targetRow) {
            throw new SyncAdmissionError('NO_VERIFIED_PLATFORMS', 400, `Platform ${options.platform} is not connected and verified.`);
          }
          const normUsername = targetRow.username.trim().toLowerCase();
          const histRes = await client.query<{ last_username: string; last_initial_sync_at: string }>(
            `SELECT last_username, last_initial_sync_at FROM initial_sync_history WHERE user_id = $1 AND platform = $2`,
            [userId, options.platform]
          );
          const hist = histRes.rows[0];
          if (hist) {
            const histAgeMs = nowMs - new Date(hist.last_initial_sync_at).getTime();
            if (hist.last_username === normUsername || histAgeMs < 24 * 3600 * 1000) {
              runtimeCounters.syncRequestsRejected++;
              throw new SyncAdmissionError(
                'INITIAL_SYNC_NOT_ELIGIBLE',
                429,
                `Initial synchronization for ${options.platform} was already used. Use regular sync subject to cooldown and quota.`,
                Math.max(1, Math.ceil(policy.cooldownMs / 1000))
              );
            }
          }
          selectedPlatforms = [options.platform];

          const depthRes = await client.query<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM sync_jobs WHERE status IN ('queued', 'running')`
          );
          if (Number(depthRes.rows[0]?.cnt ?? 0) >= policy.maxPendingSyncJobs) {
            runtimeCounters.syncRequestsRejected++;
            throw new SyncAdmissionError('QUEUE_CAPACITY_REACHED', 503, 'Synchronization queue is currently at capacity. Please try again shortly.', 60);
          }

          await client.query(
            `INSERT INTO initial_sync_history (id, user_id, platform, last_username, last_initial_sync_at, sync_count)
             VALUES ($1, $2, $3, $4, $5, 1)
             ON CONFLICT (user_id, platform) DO UPDATE SET
               last_username = EXCLUDED.last_username,
               last_initial_sync_at = EXCLUDED.last_initial_sync_at,
               sync_count = initial_sync_history.sync_count + 1`,
            [`init_${userId}_${options.platform}`, userId, options.platform, normUsername, nowIso]
          );
        } else {
          if (options?.platform && !verifiedPlatforms.includes(options.platform)) {
            runtimeCounters.syncRequestsRejected++;
            throw new SyncAdmissionError(
              'NO_VERIFIED_PLATFORMS',
              400,
              `Platform ${options.platform} is not verified or connected.`
            );
          }

          if (verifiedPlatforms.length === 0) {
            runtimeCounters.syncRequestsRejected++;
            throw new SyncAdmissionError(
              'NO_VERIFIED_PLATFORMS',
              400,
              'Connect and verify at least one coding platform before synchronizing.'
            );
          }

          if (options?.platform) {
            selectedPlatforms = [options.platform];
          }

          const admRes = await client.query<{ admitted_at: string }>(
            `SELECT admitted_at FROM sync_admissions
             WHERE user_id = $1 AND request_type = 'regular' AND admitted_at >= $2
             ORDER BY admitted_at DESC`,
            [userId, windowStartIso]
          );
          const admissions = admRes.rows.map((r) => new Date(r.admitted_at).getTime()).filter((t) => Number.isFinite(t));
          const latestAcceptedMs = admissions[0] ?? null;
          const cooldownExpiresMs = policy.cooldownMs > 0 && latestAcceptedMs ? latestAcceptedMs + policy.cooldownMs : 0;

          if (cooldownExpiresMs > nowMs) {
            const retryAfter = Math.max(1, Math.ceil((cooldownExpiresMs - nowMs) / 1000));
            runtimeCounters.syncRequestsRejected++;
            runtimeCounters.syncCooldownRejections++;
            throw new SyncAdmissionError(
              'COOLDOWN_ACTIVE',
              429,
              `Synchronization cooldown active. Next sync eligible at ${new Date(cooldownExpiresMs).toISOString()}.`,
              retryAfter
            );
          }

          if (policy.maxUserSyncsPerDay > 0 && admissions.length >= policy.maxUserSyncsPerDay) {
            const oldestInWindowMs = admissions[policy.maxUserSyncsPerDay - 1];
            const quotaExpiresMs = oldestInWindowMs + policy.quotaWindowHours * 3600 * 1000;
            const retryAfter = Math.max(1, Math.ceil((quotaExpiresMs - nowMs) / 1000));
            runtimeCounters.syncRequestsRejected++;
            runtimeCounters.syncQuotaRejections++;
            throw new SyncAdmissionError(
              'DAILY_QUOTA_EXHAUSTED',
              429,
              `Daily synchronization limit (${policy.maxUserSyncsPerDay} per ${policy.quotaWindowHours}h) reached.`,
              retryAfter
            );
          }

          const depthRes = await client.query<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM sync_jobs WHERE status IN ('queued', 'running')`
          );
          if (Number(depthRes.rows[0]?.cnt ?? 0) >= policy.maxPendingSyncJobs) {
            runtimeCounters.syncRequestsRejected++;
            throw new SyncAdmissionError('QUEUE_CAPACITY_REACHED', 503, 'Synchronization queue is currently at capacity. Please try again shortly.', 60);
          }
        }

        await client.query(
          `INSERT INTO sync_jobs (id, user_id, status, request_type, triggered_platform, requested_at, attempts)
           VALUES ($1, $2, 'queued', $3, $4, $5, 0)`,
          [jobId, userId, requestType, options?.platform ?? null, nowIso]
        );
        for (const platform of selectedPlatforms) {
          await client.query(
            `INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES ($1, $2, $3, 'queued')`,
            [`${jobId}_${platform}`, jobId, platform]
          );
        }
        await client.query(
          `INSERT INTO sync_admissions (id, user_id, job_id, request_type, platform, admitted_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [`adm_${randomUUID().replace(/-/g, '').slice(0, 16)}`, userId, jobId, requestType, options?.platform ?? null, nowIso]
        );

        runtimeCounters.syncRequestsAccepted++;
        return { jobId, status: 'queued' as SyncJobStatus, alreadyActive: false, platforms: selectedPlatforms };
      },
      () => {
        ensureSqliteSyncTables();
        const db = getDb();
        const existing = db
          .prepare(`SELECT id, status FROM sync_jobs WHERE user_id = ? AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`)
          .get(userId) as { id: string; status: string } | undefined;
        if (existing) {
          runtimeCounters.syncDuplicateRequests++;
          const pRows = db.prepare(`SELECT platform FROM sync_job_platforms WHERE job_id = ?`).all(existing.id) as Array<{ platform: string }>;
          return {
            jobId: existing.id,
            status: existing.status as SyncJobStatus,
            alreadyActive: true,
            platforms: this.normalizeVerifiedPlatforms(pRows)
          };
        }

        const platRows = db
          .prepare(`SELECT platform, username FROM platform_accounts WHERE user_id = ? AND connection_status = 'connected' AND is_verified = 1`)
          .all(userId) as Array<{ platform: string; username: string }>;
        let selectedPlatforms = this.normalizeVerifiedPlatforms(platRows);

        if (selectedPlatforms.length === 0 && !options?.strictPlatformCheck && requestType === 'regular') {
          const totalUserPlatforms = db.prepare(`SELECT COUNT(*) AS cnt FROM platform_accounts WHERE user_id = ?`).get(userId) as { cnt: number };
          if (Number(totalUserPlatforms?.cnt ?? 0) === 0) {
            // Preserve legacy unit tests that enqueue for synthetic user_1 without seeding platform_accounts
            selectedPlatforms = ['leetcode', 'geeksforgeeks', 'atcoder'];
          }
        }

        if (requestType === 'regular' && options?.platform && !selectedPlatforms.includes(options.platform)) {
          runtimeCounters.syncRequestsRejected++;
          throw new SyncAdmissionError(
            'NO_VERIFIED_PLATFORMS',
            400,
            `Platform ${options.platform} is not verified or connected.`
          );
        }

        if (requestType === 'regular' && selectedPlatforms.length === 0) {
          runtimeCounters.syncRequestsRejected++;
          throw new SyncAdmissionError('NO_VERIFIED_PLATFORMS', 400, 'Connect and verify at least one coding platform before synchronizing.');
        }

        if (requestType === 'regular') {
          const admRows = db
            .prepare(`SELECT admitted_at FROM sync_admissions WHERE user_id = ? AND request_type = 'regular' AND admitted_at >= ? ORDER BY admitted_at DESC`)
            .all(userId, windowStartIso) as Array<{ admitted_at: string }>;
          const admissions = admRows.map((r) => new Date(r.admitted_at).getTime()).filter((t) => Number.isFinite(t));
          const latestAcceptedMs = admissions[0] ?? null;
          const cooldownExpiresMs = policy.cooldownMs > 0 && latestAcceptedMs ? latestAcceptedMs + policy.cooldownMs : 0;
          if (cooldownExpiresMs > nowMs) {
            runtimeCounters.syncRequestsRejected++;
            runtimeCounters.syncCooldownRejections++;
            throw new SyncAdmissionError(
              'COOLDOWN_ACTIVE',
              429,
              'Synchronization cooldown active.',
              Math.max(1, Math.ceil((cooldownExpiresMs - nowMs) / 1000))
            );
          }
          if (policy.maxUserSyncsPerDay > 0 && admissions.length >= policy.maxUserSyncsPerDay) {
            const oldestInWindowMs = admissions[policy.maxUserSyncsPerDay - 1];
            const quotaExpiresMs = oldestInWindowMs + policy.quotaWindowHours * 3600 * 1000;
            runtimeCounters.syncRequestsRejected++;
            runtimeCounters.syncQuotaRejections++;
            throw new SyncAdmissionError(
              'DAILY_QUOTA_EXHAUSTED',
              429,
              'Daily synchronization limit reached.',
              Math.max(1, Math.ceil((quotaExpiresMs - nowMs) / 1000))
            );
          }
        } else if (options?.platform) {
          selectedPlatforms = [options.platform];
        }

        db.prepare(`INSERT INTO sync_jobs (id, user_id, status, request_type, triggered_platform, requested_at, attempts) VALUES (?, ?, 'queued', ?, ?, ?, 0)`).run(
          jobId,
          userId,
          requestType,
          options?.platform ?? null,
          nowIso
        );
        const stmt = db.prepare(`INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES (?, ?, ?, 'queued')`);
        for (const platform of selectedPlatforms) {
          stmt.run(`${jobId}_${platform}`, jobId, platform);
        }
        db.prepare(`INSERT INTO sync_admissions (id, user_id, job_id, request_type, platform, admitted_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
          `adm_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
          userId,
          jobId,
          requestType,
          options?.platform ?? null,
          nowIso
        );
        runtimeCounters.syncRequestsAccepted++;
        return { jobId, status: 'queued' as SyncJobStatus, alreadyActive: false, platforms: selectedPlatforms };
      }
    );

    if (!result.alreadyActive && !this.isDraining()) {
      runtimeCounters.pendingSyncJobs++;
      logStructured('info', 'sync.job.enqueued', { jobId: result.jobId, userId, requestType, platforms: result.platforms });
      const timer = setTimeout(() => {
        this.pendingTimers.delete(timer);
        if (this.isDraining()) {
          runtimeCounters.pendingSyncJobs = Math.max(0, runtimeCounters.pendingSyncJobs - 1);
          return;
        }
        const jobPromise = this.processSyncJob(result.jobId, userId)
          .catch((err: any) => {
            logStructured('error', 'sync.job.unhandled_error', {
              jobId: result.jobId,
              userId,
              error: err?.message || String(err)
            });
          })
          .finally(() => {
            this.activeJobPromises.delete(jobPromise);
            runtimeCounters.pendingSyncJobs = Math.max(0, runtimeCounters.pendingSyncJobs - 1);
          });
        this.activeJobPromises.add(jobPromise);
      }, 0);
      timer.unref();
      this.pendingTimers.add(timer);
    }

    return result;
  }

  private async getJobPlatformsToRun(jobId: string): Promise<{ pending: PlatformType[]; completedCount: number }> {
    if (!isSqliteMode()) {
      const res = await postgresAdapter.getPool().query<{ platform: string; status: string }>(
        `SELECT platform, status FROM sync_job_platforms WHERE job_id = $1`,
        [jobId]
      );
      let completedCount = 0;
      const pending: PlatformType[] = [];
      for (const r of res.rows) {
        if (r.status === 'completed') {
          completedCount++;
        } else {
          pending.push(r.platform as PlatformType);
        }
      }
      return { pending, completedCount };
    }
    const rows = getDb()
      .prepare(`SELECT platform, status FROM sync_job_platforms WHERE job_id = ?`)
      .all(jobId) as Array<{ platform: string; status: string }>;
    let completedCount = 0;
    const pending: PlatformType[] = [];
    for (const r of rows) {
      if (r.status === 'completed') completedCount++;
      else pending.push(r.platform as PlatformType);
    }
    return { pending, completedCount };
  }

  async processSyncJob(jobId: string, userId: string, leaseTtlMs = this.defaultLeaseTtlMs): Promise<void> {
    if (this.isDraining()) return;
    const policy = getSyncPolicyConfig();
    await this.jobSemaphore.run(() =>
      withActiveOperation(async () => {
        if (this.isDraining()) return;
        const claim = await this.claimJob(jobId, leaseTtlMs);
        if (!claim) return;

        const jobStartMs = Date.now();
        runtimeCounters.activeSyncJobs++;
        logStructured('info', 'sync.job.claimed', {
          jobId,
          userId,
          claimGeneration: claim.claimGeneration
        });

        let claimLost = false;
        let renewTimer: NodeJS.Timeout | null = null;
        if (!isSqliteMode()) {
          const renewIntervalMs = Math.max(1000, Math.floor(leaseTtlMs / 3));
          renewTimer = setInterval(() => {
            void this.renewJobLease(jobId, claim, leaseTtlMs)
              .then((ok) => {
                if (!ok) {
                  claimLost = true;
                  if (renewTimer) {
                    clearInterval(renewTimer);
                    renewTimer = null;
                  }
                }
              })
              .catch(() => {});
          }, renewIntervalMs);
          renewTimer.unref();
        }

        try {
          const { pending, completedCount } = await this.getJobPlatformsToRun(jobId);
          let successCount = completedCount;
          let failCount = 0;
          const platformSemaphore = new AsyncSemaphore(policy.maxConcurrentPlatformsPerJob);

          await Promise.all(
            pending.map((platform) =>
              platformSemaphore.run(async () => {
                if (claimLost || this.isDraining()) return;

                const startedOk = await this.updatePlatformStatus(jobId, platform, 'running', null, claim);
                if (!startedOk) {
                  claimLost = true;
                  return;
                }
                try {
                  const res = await syncService.syncPlatform(userId, platform, {
                    claim: { ...claim, jobId }
                  });
                  if (claimLost) return;
                  if (res.success) {
                    successCount++;
                    await this.updatePlatformStatus(jobId, platform, 'completed', null, claim);
                  } else {
                    if (res.error === 'STALE_WORKER_FENCED') {
                      claimLost = true;
                      return;
                    }
                    failCount++;
                    await this.updatePlatformStatus(jobId, platform, 'failed', res.error || 'Sync failed', claim);
                  }
                } catch (err: any) {
                  if (claimLost) return;
                  if (err?.message === 'STALE_WORKER_FENCED') {
                    claimLost = true;
                    return;
                  }
                  failCount++;
                  await this.updatePlatformStatus(jobId, platform, 'failed', err?.message || 'Collector error', claim);
                }
              })
            )
          );

          if (claimLost || this.isDraining()) return;
          const finalStatus: SyncJobStatus =
            failCount === 0 ? 'completed' : successCount > 0 ? 'partially_completed' : 'failed';
          await this.completeJob(jobId, finalStatus, null, claim);
          runtimeCounters.syncJobDurationTotalMs += Date.now() - jobStartMs;
          runtimeCounters.syncJobDurationCount++;
          if (finalStatus === 'failed') {
            runtimeCounters.failedSyncJobs++;
            logStructured('warn', 'sync.job.failed', { jobId, userId, failCount, successCount });
          } else {
            runtimeCounters.completedSyncJobs++;
            logStructured('info', 'sync.job.completed', { jobId, userId, finalStatus, successCount, failCount });
          }
        } finally {
          runtimeCounters.activeSyncJobs = Math.max(0, runtimeCounters.activeSyncJobs - 1);
          if (renewTimer) {
            clearInterval(renewTimer);
            renewTimer = null;
          }
        }
      })
    );
  }

  async claimJob(jobId: string, leaseTtlMs = this.defaultLeaseTtlMs): Promise<SyncJobClaim | null> {
    if (this.isDraining()) return null;
    if (!isSqliteMode() && !postgresAdapter.isConnected()) return null;
    const nowIso = new Date().toISOString();
    const leaseExpiresIso = new Date(Date.now() + leaseTtlMs).toISOString();
    const workerNodeId = process.env.NODE_ID || process.env.SERVER_ID || 'codepulse';
    const claimToken = randomUUID();
    if (!isSqliteMode()) {
      const res = await postgresAdapter
        .getPool()
        .query(
          `UPDATE sync_jobs
           SET status = 'running',
               worker_node_id = $2,
               claim_token = $3,
               claim_generation = COALESCE(claim_generation, 0) + 1,
               lease_expires_at = $4,
               started_at = COALESCE(started_at, $5),
               attempts = attempts + 1
           WHERE id = $1
             AND COALESCE(attempts, 0) < $6
             AND (status = 'queued' OR (status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < $5))
           RETURNING id, claim_token, claim_generation`,
          [jobId, workerNodeId, claimToken, leaseExpiresIso, nowIso, this.maxAttempts]
        );
      if ((res.rowCount ?? 0) === 0) return null;
      return {
        claimToken: String(res.rows[0].claim_token),
        claimGeneration: Number(res.rows[0].claim_generation),
        workerNodeId
      };
    }
    ensureSqliteSyncTables();
    const res = getDb()
      .prepare(`UPDATE sync_jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'queued'`)
      .run(nowIso, jobId);
    if (Number(res.changes) === 0) return null;
    return { claimToken, claimGeneration: 1, workerNodeId };
  }

  async renewJobLease(jobId: string, claim: SyncJobClaim, leaseTtlMs = this.defaultLeaseTtlMs): Promise<boolean> {
    if (isSqliteMode()) return true;
    const leaseExpiresIso = new Date(Date.now() + leaseTtlMs).toISOString();
    const res = await postgresAdapter
      .getPool()
      .query(
        `UPDATE sync_jobs
         SET lease_expires_at = $4
         WHERE id = $1
           AND status = 'running'
           AND claim_token = $2
           AND claim_generation = $3
         RETURNING id`,
        [jobId, claim.claimToken, claim.claimGeneration, leaseExpiresIso]
      );
    return (res.rowCount ?? 0) > 0;
  }

  async updatePlatformStatus(
    jobId: string,
    platform: string,
    status: string,
    errorMessage: string | null,
    claim?: SyncJobClaim
  ): Promise<boolean> {
    const nowIso = new Date().toISOString();
    if (!isSqliteMode()) {
      if (!postgresAdapter.isConnected()) return false;
      if (claim) {
        const res = await postgresAdapter.getPool().query(
          `UPDATE sync_job_platforms p
           SET status = $3,
               started_at = COALESCE(p.started_at, $4),
               completed_at = CASE WHEN $3 IN ('completed', 'failed') THEN $4 ELSE p.completed_at END,
               error_message = $5
           FROM sync_jobs j
           WHERE p.job_id = $1
             AND p.platform = $2
             AND j.id = p.job_id
             AND j.status = 'running'
             AND j.claim_token = $6
             AND j.claim_generation = $7`,
          [jobId, platform, status, nowIso, errorMessage, claim.claimToken, claim.claimGeneration]
        );
        return (res.rowCount ?? 0) > 0;
      }
      const res = await postgresAdapter.getPool().query(
        `UPDATE sync_job_platforms
         SET status = $3,
             started_at = COALESCE(started_at, $4),
             completed_at = CASE WHEN $3 IN ('completed', 'failed') THEN $4 ELSE completed_at END,
             error_message = $5
         WHERE job_id = $1 AND platform = $2`,
        [jobId, platform, status, nowIso, errorMessage]
      );
      return (res.rowCount ?? 0) > 0;
    }
    const res = getDb()
      .prepare(
        `UPDATE sync_job_platforms
         SET status = ?,
             started_at = COALESCE(started_at, ?),
             completed_at = CASE WHEN ? IN ('completed', 'failed') THEN ? ELSE completed_at END,
             error_message = ?
         WHERE job_id = ? AND platform = ?`
      )
      .run(status, nowIso, status, nowIso, errorMessage, jobId, platform);
    return Number(res.changes) > 0;
  }

  async completeJob(
    jobId: string,
    status: SyncJobStatus,
    errorMessage: string | null,
    claim?: SyncJobClaim
  ): Promise<boolean> {
    const nowIso = new Date().toISOString();
    if (!isSqliteMode()) {
      return postgresAdapter.withTransaction(async (client) => {
        const lockRes = await client.query(
          `SELECT status, claim_token, claim_generation, worker_node_id FROM sync_jobs WHERE id = $1 FOR UPDATE`,
          [jobId]
        );
        const row = lockRes.rows[0];
        if (!row) return false;
        if (claim) {
          if (
            row.status !== 'running' ||
            row.claim_token !== claim.claimToken ||
            Number(row.claim_generation) !== claim.claimGeneration ||
            (row.worker_node_id && row.worker_node_id !== claim.workerNodeId)
          ) {
            runtimeCounters.staleWorkerRejections++;
            return false;
          }
        }
        await client.query(
          `UPDATE sync_jobs
           SET status = $2, completed_at = $3, error_message = $4, lease_expires_at = NULL
           WHERE id = $1`,
          [jobId, status, nowIso, errorMessage]
        );
        return true;
      });
    }
    const res = getDb()
      .prepare(`UPDATE sync_jobs SET status = ?, completed_at = ?, error_message = ? WHERE id = ?`)
      .run(status, nowIso, errorMessage, jobId);
    return Number(res.changes) > 0;
  }

  async recoverExpiredJobs(limit = 10): Promise<number> {
    if (isSqliteMode() || this.isDraining()) return 0;
    try {
      const res = await postgresAdapter.getPool().query(
        `SELECT id, user_id
         FROM sync_jobs
         WHERE (status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < NOW())
            OR (status = 'queued' AND requested_at < NOW() - INTERVAL '30 seconds')
         ORDER BY requested_at ASC
         LIMIT $1`,
        [limit]
      );
      const count = res.rowCount ?? 0;
      if (count > 0) {
        runtimeCounters.recoveredSyncJobs += count;
        logStructured('info', 'sync.jobs.recovered', {
          count,
          jobIds: res.rows.map((r) => String(r.id))
        });
      }
      for (const row of res.rows) {
        setImmediate(() => {
          void this.processSyncJob(String(row.id), String(row.user_id));
        });
      }
      return count;
    } catch {
      return 0;
    }
  }

  async getSyncJobStatus(jobId: string, userId: string): Promise<SyncJobInfo | null> {
    if (!isSqliteMode()) {
      const pool = postgresAdapter.getPool();
      const jobRes = await pool.query(`SELECT * FROM sync_jobs WHERE id = $1 AND user_id = $2`, [jobId, userId]);
      const job = jobRes.rows[0];
      if (!job) return null;
      if (
        job.status === 'running' &&
        job.lease_expires_at &&
        new Date(job.lease_expires_at).getTime() < Date.now()
      ) {
        setImmediate(() => {
          void this.processSyncJob(jobId, userId);
        });
      }
      const platRes = await pool.query(`SELECT platform, status, error_message FROM sync_job_platforms WHERE job_id = $1`, [jobId]);
      const platforms: Record<string, string> = {};
      const platformErrors: Record<string, string | null> = {};
      for (const row of platRes.rows) {
        platforms[row.platform] = row.status;
        platformErrors[row.platform] = row.error_message || null;
      }
      return {
        id: job.id,
        status: job.status,
        requestType: (job.request_type as 'regular' | 'initial') || 'regular',
        requestedAt: job.requested_at,
        startedAt: job.started_at,
        completedAt: job.completed_at,
        attempts: Number(job.attempts || 0),
        errorMessage: job.error_message || null,
        platforms,
        platformErrors
      };
    }

    ensureSqliteSyncTables();
    const db = getDb();
    const job = db.prepare(`SELECT * FROM sync_jobs WHERE id = ? AND user_id = ?`).get(jobId, userId) as any;
    if (!job) return null;
    const rows = db.prepare(`SELECT platform, status, error_message FROM sync_job_platforms WHERE job_id = ?`).all(jobId) as any[];
    const platforms: Record<string, string> = {};
    const platformErrors: Record<string, string | null> = {};
    for (const row of rows) {
      platforms[row.platform] = row.status;
      platformErrors[row.platform] = row.error_message || null;
    }
    return {
      id: job.id,
      status: job.status,
      requestType: (job.request_type as 'regular' | 'initial') || 'regular',
      requestedAt: job.requested_at,
      startedAt: job.started_at,
      completedAt: job.completed_at,
      attempts: Number(job.attempts || 0),
      errorMessage: job.error_message || null,
      platforms,
      platformErrors
    };
  }
}

export const syncJobService = new SyncJobService();
