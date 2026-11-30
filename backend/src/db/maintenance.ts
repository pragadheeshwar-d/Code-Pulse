import { getDb } from './database.js';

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
export function runDatabaseMaintenance(): MaintenanceReport {
  const db = getDb();
  const timestamp = new Date().toISOString();

  let prunedSyncLogs = 0;
  let prunedSnapshots = 0;
  let prunedSessions = 0;

  try {
    // 1. Prune sync logs older than 30 days
    const logResult = db.prepare(`
      DELETE FROM sync_logs 
      WHERE started_at < datetime('now', '-30 days')
    `).run();
    prunedSyncLogs = Number(logResult.changes);

    // 2. Prune old snapshots (>90 days), preserving at least the most recent snapshot per platform account
    const snapshotResult = db.prepare(`
      DELETE FROM stat_snapshots 
      WHERE recorded_at < datetime('now', '-90 days')
        AND id NOT IN (
          SELECT id FROM (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY platform_account_id ORDER BY recorded_at DESC) as rn
            FROM stat_snapshots
          ) WHERE rn = 1
        )
    `).run();
    prunedSnapshots = Number(snapshotResult.changes);

    // 3. Prune expired auth sessions
    try {
      const sessionResult = db.prepare(`
        DELETE FROM "session" 
        WHERE expiresAt < datetime('now')
      `).run();
      prunedSessions = Number(sessionResult.changes);
    } catch {
      // Table may not have expired sessions
    }

    // 4. Run SQLite query planner optimization
    try {
      db.exec('PRAGMA optimize;');
    } catch {
      // Ignore pragma errors
    }

    console.log(
      `[DbMaintenance] Maintenance completed at ${timestamp}: pruned ${prunedSyncLogs} sync logs, ` +
      `${prunedSnapshots} old snapshots, ${prunedSessions} expired sessions.`
    );
  } catch (err: any) {
    console.error(`[DbMaintenance] Maintenance encountered error:`, err.message);
  }

  return {
    prunedSyncLogs,
    prunedSnapshots,
    prunedSessions,
    timestamp
  };
}
