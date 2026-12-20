import { randomUUID } from 'node:crypto';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { getDb } from '../db/database.js';
import { isPrimaryWriteEnabled, withActiveOperation, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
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

export class SyncJobService {
  async enqueueSyncJob(userId: string): Promise<{ jobId: string; status: SyncJobStatus; alreadyActive: boolean }> {
    if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby') {
      throw new Error('STANDBY_READ_ONLY');
    }
    if (!isSqliteMode() && !isPrimaryWriteEnabled()) {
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
        const existing = await client.query(
          `SELECT id, status FROM sync_jobs WHERE user_id = $1 AND status IN ('queued', 'running') ORDER BY requested_at DESC LIMIT 1`,
          [userId]
        );
        if (existing.rows[0]) {
          return {
            jobId: String(existing.rows[0].id),
            status: existing.rows[0].status as SyncJobStatus,
            alreadyActive: true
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

  async processSyncJob(jobId: string, userId: string): Promise<void> {
    if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby') return;
    if (!isSqliteMode() && !isPrimaryWriteEnabled()) return;

    await withActiveOperation(async () => {
      const claimed = await this.claimJob(jobId);
      if (!claimed) return;

      let successCount = 0;
      let failCount = 0;

      await Promise.all(
        SYNC_JOB_PLATFORMS.map(async (platform) => {
          if ((process.env.NODE_ROLE || 'primary').toLowerCase() === 'standby' || (!isSqliteMode() && !isPrimaryWriteEnabled())) {
            failCount++;
            await this.updatePlatformStatus(jobId, platform, 'failed', 'WRITE_AUTHORITY_UNAVAILABLE');
            return;
          }

          await this.updatePlatformStatus(jobId, platform, 'running', null);
          try {
            const res = await syncService.syncPlatform(userId, platform);
            if (res.success) {
              successCount++;
              await this.updatePlatformStatus(jobId, platform, 'completed', null);
            } else {
              failCount++;
              await this.updatePlatformStatus(jobId, platform, 'failed', res.error || 'Sync failed');
            }
          } catch (err: any) {
            failCount++;
            await this.updatePlatformStatus(jobId, platform, 'failed', err?.message || 'Collector error');
          }
        })
      );

      const finalStatus: SyncJobStatus =
        failCount === 0 ? 'completed' : successCount > 0 ? 'partially_completed' : 'failed';
      await this.updateJobStatus(jobId, finalStatus, null);
    });
  }

  private async claimJob(jobId: string): Promise<boolean> {
    const nowIso = new Date().toISOString();
    if (!isSqliteMode()) {
      const res = await postgresAdapter
        .getPool()
        .query(
          `UPDATE sync_jobs SET status = 'running', started_at = $2, attempts = attempts + 1 WHERE id = $1 AND status = 'queued' RETURNING id`,
          [jobId, nowIso]
        );
      return (res.rowCount ?? 0) > 0;
    }
    ensureSqliteSyncTables();
    const res = getDb()
      .prepare(`UPDATE sync_jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ? AND status = 'queued'`)
      .run(nowIso, jobId);
    return Number(res.changes) > 0;
  }

  private async updatePlatformStatus(
    jobId: string,
    platform: string,
    status: string,
    errorMessage: string | null
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    if (!isSqliteMode()) {
      await postgresAdapter.getPool().query(
        `UPDATE sync_job_platforms
         SET status = $3,
             started_at = COALESCE(started_at, $4),
             completed_at = CASE WHEN $3 IN ('completed', 'failed') THEN $4 ELSE completed_at END,
             error_message = $5
         WHERE job_id = $1 AND platform = $2`,
        [jobId, platform, status, nowIso, errorMessage]
      );
      return;
    }
    getDb()
      .prepare(
        `UPDATE sync_job_platforms
         SET status = ?,
             started_at = COALESCE(started_at, ?),
             completed_at = CASE WHEN ? IN ('completed', 'failed') THEN ? ELSE completed_at END,
             error_message = ?
         WHERE job_id = ? AND platform = ?`
      )
      .run(status, nowIso, status, nowIso, errorMessage, jobId, platform);
  }

  private async updateJobStatus(jobId: string, status: SyncJobStatus, errorMessage: string | null): Promise<void> {
    const nowIso = new Date().toISOString();
    if (!isSqliteMode()) {
      await postgresAdapter.getPool().query(
        `UPDATE sync_jobs SET status = $2, completed_at = $3, error_message = $4 WHERE id = $1`,
        [jobId, status, nowIso, errorMessage]
      );
      return;
    }
    getDb()
      .prepare(`UPDATE sync_jobs SET status = ?, completed_at = ?, error_message = ? WHERE id = ?`)
      .run(status, nowIso, errorMessage, jobId);
  }

  async getSyncJobStatus(jobId: string, userId: string): Promise<SyncJobInfo | null> {
    if (!isSqliteMode()) {
      const pool = postgresAdapter.getPool();
      const jobRes = await pool.query(`SELECT * FROM sync_jobs WHERE id = $1 AND user_id = $2`, [jobId, userId]);
      const job = jobRes.rows[0];
      if (!job) return null;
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
