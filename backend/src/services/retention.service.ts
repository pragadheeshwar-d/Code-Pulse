import { randomUUID } from 'node:crypto';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';

export interface RetentionConfig {
  enabled: boolean;
  dryRun: boolean;
  dailySnapshotRetentionDays: number;
  successfulSyncLogRetentionDays: number;
  failedSyncLogRetentionDays: number;
  securityLogRetentionDays: number;
  batchSize: number;
}

export interface RetentionResult {
  dryRun: boolean;
  enabled: boolean;
  aggregatedWeeks: number;
  eligibleSnapshots: number;
  prunedSnapshots: number;
  eligibleSuccessSyncLogs: number;
  prunedSuccessSyncLogs: number;
  eligibleFailedSyncLogs: number;
  prunedFailedSyncLogs: number;
  eligibleAuditLogs: number;
  prunedAuditLogs: number;
}

export function getRetentionConfig(): RetentionConfig {
  return {
    enabled: process.env.RETENTION_ENABLED === 'true',
    dryRun: process.env.RETENTION_DRY_RUN !== 'false',
    dailySnapshotRetentionDays: Math.max(30, Number(process.env.DAILY_SNAPSHOT_RETENTION_DAYS || 90)),
    successfulSyncLogRetentionDays: Math.max(7, Number(process.env.SUCCESSFUL_SYNC_LOG_RETENTION_DAYS || 30)),
    failedSyncLogRetentionDays: Math.max(30, Number(process.env.FAILED_SYNC_LOG_RETENTION_DAYS || 90)),
    securityLogRetentionDays: Math.max(90, Number(process.env.SECURITY_LOG_RETENTION_DAYS || 180)),
    batchSize: Math.max(50, Math.min(2000, Number(process.env.RETENTION_BATCH_SIZE || 500)))
  };
}

/**
 * Aggregates older daily stat_snapshots into weekly_stat_aggregates idempotently
 * before any eligible snapshot pruning can occur.
 * Never touches assignment evidence or institution membership history.
 */
export async function runBalancedRetention(override?: Partial<RetentionConfig>): Promise<RetentionResult> {
  const cfg = { ...getRetentionConfig(), ...override };
  const result: RetentionResult = {
    dryRun: cfg.dryRun,
    enabled: cfg.enabled,
    aggregatedWeeks: 0,
    eligibleSnapshots: 0,
    prunedSnapshots: 0,
    eligibleSuccessSyncLogs: 0,
    prunedSuccessSyncLogs: 0,
    eligibleFailedSyncLogs: 0,
    prunedFailedSyncLogs: 0,
    eligibleAuditLogs: 0,
    prunedAuditLogs: 0
  };

  if (!isPostgresEnabled()) return result;

  const snapCutoff = new Date(Date.now() - cfg.dailySnapshotRetentionDays * 86400_000).toISOString();
  const successLogCutoff = new Date(Date.now() - cfg.successfulSyncLogRetentionDays * 86400_000).toISOString();
  const failedLogCutoff = new Date(Date.now() - cfg.failedSyncLogRetentionDays * 86400_000).toISOString();
  const auditCutoff = new Date(Date.now() - cfg.securityLogRetentionDays * 86400_000).toISOString();

  // 1. Compute eligible counts (excluding latest snapshot per platform_account)
  const [snapCountQ, succCountQ, failCountQ, audCountQ] = await Promise.all([
    postgresAdapter.query<{ c: number }>(
      `WITH latest AS (
         SELECT DISTINCT ON (platform_account_id) id
         FROM stat_snapshots
         ORDER BY platform_account_id, recorded_at DESC
       )
       SELECT COUNT(*)::int AS c
       FROM stat_snapshots s
       WHERE s.recorded_at < $1
         AND s.id NOT IN (SELECT id FROM latest)`,
      [snapCutoff]
    ),
    postgresAdapter.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM sync_logs WHERE status = 'success' AND started_at < $1`,
      [successLogCutoff]
    ),
    postgresAdapter.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM sync_logs WHERE status <> 'success' AND started_at < $1`,
      [failedLogCutoff]
    ),
    postgresAdapter.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM audit_logs WHERE created_at < $1`,
      [auditCutoff]
    )
  ]);

  result.eligibleSnapshots = snapCountQ.rows[0]?.c || 0;
  result.eligibleSuccessSyncLogs = succCountQ.rows[0]?.c || 0;
  result.eligibleFailedSyncLogs = failCountQ.rows[0]?.c || 0;
  result.eligibleAuditLogs = audCountQ.rows[0]?.c || 0;

  if (!cfg.enabled || cfg.dryRun) {
    return result;
  }

  // 2. Aggregate weekly summaries idempotently before deleting old daily snapshots
  await withAuthoritativeTransaction(
    {
      operationType: 'custom',
      entityType: 'retention-cycle',
      entityId: `ret_${Date.now()}`,
      payload: { snapCutoff, batchSize: cfg.batchSize },
      schemaVersion: 1
    },
    async (client) => {
      const aggRes = await client.query(
        `INSERT INTO weekly_stat_aggregates (
           id, user_id, platform, week_start, problems_solved,
           rating_open, rating_close, rating_min, rating_max, active_days, created_at
         )
         SELECT
           $2 || '_' || user_id || '_' || platform || '_' || to_char(date_trunc('week', recorded_at), 'YYYYMMDD'),
           user_id,
           platform,
           date_trunc('week', recorded_at)::date AS week_start,
           MAX(total_solved) AS problems_solved,
           (ARRAY_AGG(rating ORDER BY recorded_at ASC))[1] AS rating_open,
           (ARRAY_AGG(rating ORDER BY recorded_at DESC))[1] AS rating_close,
           MIN(rating) AS rating_min,
           MAX(rating) AS rating_max,
           MAX(active_days) AS active_days,
           NOW()
         FROM stat_snapshots
         WHERE recorded_at < $1
         GROUP BY user_id, platform, date_trunc('week', recorded_at)
         ON CONFLICT (user_id, platform, week_start) DO UPDATE SET
           problems_solved = GREATEST(weekly_stat_aggregates.problems_solved, EXCLUDED.problems_solved),
           rating_close = COALESCE(EXCLUDED.rating_close, weekly_stat_aggregates.rating_close),
           rating_min = LEAST(weekly_stat_aggregates.rating_min, EXCLUDED.rating_min),
           rating_max = GREATEST(weekly_stat_aggregates.rating_max, EXCLUDED.rating_max)`,
        [snapCutoff, randomUUID().slice(0, 8)]
      );
      result.aggregatedWeeks = aggRes.rowCount ?? 0;

      const delSnaps = await client.query(
        `WITH latest AS (
           SELECT DISTINCT ON (platform_account_id) id
           FROM stat_snapshots
           ORDER BY platform_account_id, recorded_at DESC
         ),
         targets AS (
           SELECT s.id FROM stat_snapshots s
           WHERE s.recorded_at < $1 AND s.id NOT IN (SELECT id FROM latest)
           LIMIT $2
         )
         DELETE FROM stat_snapshots WHERE id IN (SELECT id FROM targets)`,
        [snapCutoff, cfg.batchSize]
      );
      result.prunedSnapshots = delSnaps.rowCount ?? 0;

      const delSucc = await client.query(
        `DELETE FROM sync_logs WHERE id IN (
           SELECT id FROM sync_logs WHERE status = 'success' AND started_at < $1 LIMIT $2
         )`,
        [successLogCutoff, cfg.batchSize]
      );
      result.prunedSuccessSyncLogs = delSucc.rowCount ?? 0;

      const delFail = await client.query(
        `DELETE FROM sync_logs WHERE id IN (
           SELECT id FROM sync_logs WHERE status <> 'success' AND started_at < $1 LIMIT $2
         )`,
        [failedLogCutoff, cfg.batchSize]
      );
      result.prunedFailedSyncLogs = delFail.rowCount ?? 0;

      const delAudit = await client.query(
        `DELETE FROM audit_logs WHERE id IN (
           SELECT id FROM audit_logs WHERE created_at < $1 LIMIT $2
         )`,
        [auditCutoff, cfg.batchSize]
      );
      result.prunedAuditLogs = delAudit.rowCount ?? 0;
    },
    () => {}
  );

  return result;
}
