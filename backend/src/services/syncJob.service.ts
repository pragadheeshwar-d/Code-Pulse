import { randomUUID } from 'node:crypto';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { getDb } from '../db/database.js';
import { isActiveActiveMode, isPrimaryWriteEnabled, withActiveOperation, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { SyncService } from './sync.service.js';
import type { PlatformType } from '../types/index.js';

const syncService = new SyncService();

export const SYNC_JOB_PLATFORMS: PlatformType[] = ['leetcode', 'geeksforgeeks', 'atcoder'];

export type SyncJobStatus = 'queued' | 'running' | 'completed' | 'partially_completed' | 'failed';

export interface SyncJobInfo {
  id: string;
  status: SyncJobStatus;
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
  return isSqliteTestFixture || (!process.env.DATABASE_URL && process.env.DB_DIALECT !== 'postgres');
}

function ensureSqliteSyncTables(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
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
  `);
}

export interface SyncJobClaim {
  claimToken: string;
  claimGeneration: number;
  workerNodeId: string;
}

export class SyncJobService {
  private readonly defaultLeaseTtlMs = 120_000;

  async enqueueSyncJob(userId: string): Promise<{ jobId: string; status: SyncJobStatus; alreadyActive: boolean }> {
    if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby') {
      throw new Error('STANDBY_READ_ONLY');
    }
    if (!isSqliteMode() && !isActiveActiveMode() && !isPrimaryWriteEnabled()) {
      throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
    }

    const jobId = `job_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const nowIso = new Date().toISOString();

    const result = await withAuthoritativeTransaction<{ jobId: string; status: SyncJobStatus; alreadyActive: boolean }>(
      {
        operationType: 'insert',
        schemaVersion: 1,
        entityType: 'sync_job',
        entityId: jobId,
        payload: { userId, jobId }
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
            new Date(row.lease_expires_at).getTime() < Date.now();
          return {
            jobId: String(row.id),
            status: row.status as SyncJobStatus,
            alreadyActive: !isExpiredRunning
          };
        }
        await client.query(
          `INSERT INTO sync_jobs (id, user_id, status, requested_at, attempts) VALUES ($1, $2, 'queued', $3, 0)`,
          [jobId, userId, nowIso]
        );
        for (const platform of SYNC_JOB_PLATFORMS) {
          await client.query(
            `INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES ($1, $2, $3, 'queued')`,
            [`${jobId}_${platform}`, jobId, platform]
          );
        }
        return { jobId, status: 'queued' as SyncJobStatus, alreadyActive: false };
      },
      () => {
        ensureSqliteSyncTables();
        const db = getDb();
        const existing = db
          .prepare(`SELECT id, status FROM sync_jobs WHERE user_id = ? AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`)
          .get(userId) as { id: string; status: string } | undefined;
        if (existing) {
          return { jobId: existing.id, status: existing.status as SyncJobStatus, alreadyActive: true };
        }
        db.prepare(`INSERT INTO sync_jobs (id, user_id, status, requested_at, attempts) VALUES (?, ?, 'queued', ?, 0)`).run(
          jobId,
          userId,
          nowIso
        );
        const stmt = db.prepare(`INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES (?, ?, ?, 'queued')`);
        for (const platform of SYNC_JOB_PLATFORMS) {
          stmt.run(`${jobId}_${platform}`, jobId, platform);
        }
        return { jobId, status: 'queued' as SyncJobStatus, alreadyActive: false };
      }
    );

    if (!result.alreadyActive) {
      setImmediate(() => {
        void this.processSyncJob(result.jobId, userId);
      });
    }

    return result;
  }

  async processSyncJob(jobId: string, userId: string, leaseTtlMs = this.defaultLeaseTtlMs): Promise<void> {
    if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby') return;
    if (!isSqliteMode() && !isActiveActiveMode() && !isPrimaryWriteEnabled()) return;

    await withActiveOperation(async () => {
      const claim = await this.claimJob(jobId, leaseTtlMs);
      if (!claim) return;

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
            .catch(() => {
              // Transient error; next tick or final transactional validation will verify claim
            });
        }, renewIntervalMs);
        renewTimer.unref();
      }

      try {
        let successCount = 0;
        let failCount = 0;

        await Promise.all(
          SYNC_JOB_PLATFORMS.map(async (platform) => {
            if (claimLost) return;
            if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby' || (!isSqliteMode() && !isActiveActiveMode() && !isPrimaryWriteEnabled())) {
              failCount++;
              await this.updatePlatformStatus(jobId, platform, 'failed', 'WRITE_AUTHORITY_UNAVAILABLE', claim);
              return;
            }

            const startedOk = await this.updatePlatformStatus(jobId, platform, 'running', null, claim);
            if (!startedOk) {
              claimLost = true;
              return;
            }
            try {
              const res = await syncService.syncPlatform(userId, platform);
              if (claimLost) return;
              if (res.success) {
                successCount++;
                await this.updatePlatformStatus(jobId, platform, 'completed', null, claim);
              } else {
                failCount++;
                await this.updatePlatformStatus(jobId, platform, 'failed', res.error || 'Sync failed', claim);
              }
            } catch (err: any) {
              if (claimLost) return;
              failCount++;
              await this.updatePlatformStatus(jobId, platform, 'failed', err?.message || 'Collector error', claim);
            }
          })
        );

        if (claimLost) return;
        const finalStatus: SyncJobStatus =
          failCount === 0 ? 'completed' : successCount > 0 ? 'partially_completed' : 'failed';
        await this.completeJob(jobId, finalStatus, null, claim);
      } finally {
        if (renewTimer) {
          clearInterval(renewTimer);
          renewTimer = null;
        }
      }
    });
  }

  async claimJob(jobId: string, leaseTtlMs = this.defaultLeaseTtlMs): Promise<SyncJobClaim | null> {
    const nowIso = new Date().toISOString();
    const leaseExpiresIso = new Date(Date.now() + leaseTtlMs).toISOString();
    const workerNodeId = process.env.NODE_ID || process.env.SERVER_ID || 'active-node';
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
             AND (status = 'queued' OR (status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < $5))
           RETURNING id, claim_token, claim_generation`,
          [jobId, workerNodeId, claimToken, leaseExpiresIso, nowIso]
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
          `SELECT status, claim_token, claim_generation FROM sync_jobs WHERE id = $1 FOR UPDATE`,
          [jobId]
        );
        const row = lockRes.rows[0];
        if (!row) return false;
        if (claim) {
          if (
            row.status !== 'running' ||
            row.claim_token !== claim.claimToken ||
            Number(row.claim_generation) !== claim.claimGeneration
          ) {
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
    if (isSqliteMode()) return 0;
    if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby') return 0;
    if (!isActiveActiveMode() && !isPrimaryWriteEnabled()) return 0;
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
      for (const row of res.rows) {
        setImmediate(() => {
          void this.processSyncJob(String(row.id), String(row.user_id));
        });
      }
      return res.rowCount ?? 0;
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
