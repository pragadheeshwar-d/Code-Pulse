import { getDb } from './database.js';
import { postgresAdapter } from './adapter/postgres.adapter.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from './postgres-fencing.js';

const MAINTENANCE_ADVISORY_LOCK_KEY = 88224466;

export interface MaintenanceReport {
  prunedSyncLogs: number;
  prunedSnapshots: number;
  prunedSessions: number;
  timestamp: string;
}

/**
 * Executes routine database pruning and index maintenance.
 * - Prunes sync_logs older than 30 days
 * - Prunes stat_snapshots older than 90 days (retaining latest per platform)
 * - Prunes expired user sessions
 * - Runs SQLite PRAGMA optimize
 */
export async function runDatabaseMaintenance(): Promise<MaintenanceReport> {
  const pgEnabled = isPostgresEnabled();
  const db = pgEnabled ? (null as any) : getDb();
  const timestamp = new Date().toISOString();

  let prunedSyncLogs = 0;
  let prunedSnapshots = 0;
  let prunedSessions = 0;

  let lockClient: any = null;
  if (pgEnabled) {
    lockClient = await postgresAdapter.getPool().connect();
    const lockRes = await lockClient.query('SELECT pg_try_advisory_lock($1) AS acquired', [MAINTENANCE_ADVISORY_LOCK_KEY]);
    if (!lockRes.rows[0]?.acquired) {
      lockClient.release();
      return { prunedSyncLogs: 0, prunedSnapshots: 0, prunedSessions: 0, timestamp };
    }
  }

  try {
    // 1. Prune sync logs older than 30 days
    const logResult = await withAuthoritativeTransaction(
      {
        operationType: 'delete',
        entityType: 'maintenance-sync-logs',
        entityId: 'sync-logs-older-than-30-days',
        payload: { job: 'database-maintenance', target: 'sync_logs', retentionDays: 30 },
        schemaVersion: 1
      },
      async (client) => {
        const res = await client.query(`DELETE FROM sync_logs WHERE started_at < NOW() - INTERVAL '30 days'`);
        return { changes: res.rowCount ?? 0 };
      },
      () => db.prepare(`
        DELETE FROM sync_logs
        WHERE started_at < datetime('now', '-30 days')
      `).run()
    );
    prunedSyncLogs = Number((logResult as any).changes ?? 0);

    // 2. Prune old snapshots (>90 days), preserving at least the most recent snapshot per platform account
    const snapshotResult = await withAuthoritativeTransaction(
      {
        operationType: 'delete',
        entityType: 'maintenance-stat-snapshots',
        entityId: 'stat-snapshots-older-than-90-days',
        payload: { job: 'database-maintenance', target: 'stat_snapshots', retentionDays: 90, preserveLatestPerAccount: true },
        schemaVersion: 1
      },
      async (client) => {
        const res = await client.query(`
          DELETE FROM stat_snapshots
          WHERE recorded_at < NOW() - INTERVAL '90 days'
            AND id NOT IN (
              SELECT id FROM (
                SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id, platform ORDER BY recorded_at DESC) as rn
                FROM stat_snapshots
              ) t WHERE rn = 1
            )
        `);
        return { changes: res.rowCount ?? 0 };
      },
      () => db.prepare(`
        DELETE FROM stat_snapshots 
        WHERE recorded_at < datetime('now', '-90 days')
          AND id NOT IN (
            SELECT id FROM (
              SELECT id, ROW_NUMBER() OVER (PARTITION BY platform_account_id ORDER BY recorded_at DESC) as rn
              FROM stat_snapshots
            ) WHERE rn = 1
          )
      `).run()
    );
    prunedSnapshots = Number((snapshotResult as any).changes ?? 0);

    // 3. Prune expired auth sessions
    try {
      const sessionResult = await withAuthoritativeTransaction(
        {
          operationType: 'delete',
          entityType: 'maintenance-expired-sessions',
          entityId: 'expired-sessions',
          payload: { job: 'database-maintenance', target: 'session', expiredOnly: true },
          schemaVersion: 1
        },
        async (client) => {
          const res = await client.query(`DELETE FROM "session" WHERE "expiresAt" < NOW()`);
          return { changes: res.rowCount ?? 0 };
        },
        () => db.prepare(`
          DELETE FROM "session" 
          WHERE expiresAt < datetime('now')
        `).run()
      );
      prunedSessions = Number((sessionResult as any).changes ?? 0);
    } catch {
      // Table may not have expired sessions
    }

    // 4. Run SQLite query planner optimization (SQLite test fixtures only)
    if (!pgEnabled && db) {
      try {
        db.exec('PRAGMA optimize;');
      } catch {
        // Ignore pragma errors
      }
    }

    console.log(
      `[DbMaintenance] Maintenance completed at ${timestamp}: pruned ${prunedSyncLogs} sync logs, ` +
      `${prunedSnapshots} old snapshots, ${prunedSessions} expired sessions.`
    );
  } catch (err: any) {
    console.error(`[DbMaintenance] Maintenance encountered error:`, err.message);
  } finally {
    if (lockClient) {
      try {
        await lockClient.query('SELECT pg_advisory_unlock($1)', [MAINTENANCE_ADVISORY_LOCK_KEY]);
      } catch {
        // ignore unlock errors
      }
      lockClient.release();
    }
  }

  return {
    prunedSyncLogs,
    prunedSnapshots,
    prunedSessions,
    timestamp
  };
}
