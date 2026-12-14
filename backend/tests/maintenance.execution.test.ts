import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { initializeDatabase } from '../src/db/schema.js';
import { getDb, closeDb } from '../src/db/database.js';
import { runDatabaseMaintenance } from '../src/db/maintenance.js';

describe('Database Maintenance: Actual Scheduled Execution & Pruning Tests', () => {
  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
  });

  afterAll(() => {
    closeDb();
  });

  it('prunes expired tiers while strictly preserving active history and latest snapshots', async () => {
    const db = getDb();
    const userId = 'user_default';
    const now = new Date();

    const tExpiredLog = new Date(now.getTime() - 45 * 86400000).toISOString();
    const tRecentLog = new Date(now.getTime() - 15 * 86400000).toISOString();
    const tFreshLog = now.toISOString();

    const tExpiredSnap = new Date(now.getTime() - 120 * 86400000).toISOString();
    const tMidSnap = new Date(now.getTime() - 95 * 86400000).toISOString();
    const tLatestSnap = now.toISOString();

    // 1. Insert Sync Logs (45d old, 15d old, fresh)
    db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, started_at)
      VALUES ('log_expired_45d', ?, 'leetcode', 'success', ?)
    `).run(userId, tExpiredLog);

    db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, started_at)
      VALUES ('log_recent_15d', ?, 'leetcode', 'success', ?)
    `).run(userId, tRecentLog);

    db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, started_at)
      VALUES ('log_fresh_today', ?, 'leetcode', 'success', ?)
    `).run(userId, tFreshLog);

    // 2. Insert Platform Account & Snapshots
    db.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
      VALUES ('pa_maint_1', ?, 'leetcode', 'maint_user', 'http://lc', 'connected', ?, ?)
    `).run(userId, tExpiredSnap, tLatestSnap);

    // Snapshot 1 (120d old) - older, redundant
    db.prepare(`
      INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
      VALUES ('snap_old_1', 'pa_maint_1', ?, 'leetcode', 10, ?)
    `).run(userId, tExpiredSnap);

    // Snapshot 2 (95d old) - older, redundant
    db.prepare(`
      INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
      VALUES ('snap_old_2', 'pa_maint_1', ?, 'leetcode', 20, ?)
    `).run(userId, tMidSnap);

    // Snapshot 3 (today) - latest
    db.prepare(`
      INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
      VALUES ('snap_latest', 'pa_maint_1', ?, 'leetcode', 50, ?)
    `).run(userId, tLatestSnap);

    // Account 2 with ONLY ONE old snapshot (>120d) - MUST NOT be pruned because it is the latest
    db.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
      VALUES ('pa_maint_2', ?, 'codeforces', 'cf_user', 'http://cf', 'connected', ?, ?)
    `).run(userId, tExpiredSnap, tExpiredSnap);

    db.prepare(`
      INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
      VALUES ('snap_cf_sole_snapshot', 'pa_maint_2', ?, 'codeforces', 80, ?)
    `).run(userId, tExpiredSnap);

    // 3. Insert Expired & Active Sessions
    db.prepare(`
      INSERT OR IGNORE INTO "user" (id, name, email, createdAt, updatedAt)
      VALUES (?, 'Dev User', 'dev_maint@codepulse.dev', ?, ?)
    `).run(userId, tFreshLog, tFreshLog);

    db.prepare(`
      INSERT INTO "session" (id, token, "userId", "expiresAt", "createdAt", "updatedAt")
      VALUES ('sess_expired', 'tok_exp', ?, ?, ?, ?)
    `).run(userId, tExpiredLog, tExpiredLog, tExpiredLog);

    db.prepare(`
      INSERT INTO "session" (id, token, "userId", "expiresAt", "createdAt", "updatedAt")
      VALUES ('sess_active', 'tok_act', ?, ?, ?, ?)
    `).run(userId, new Date(now.getTime() + 86400000).toISOString(), tFreshLog, tFreshLog);

    // Execute Maintenance Routine
    const report1 = await runDatabaseMaintenance();

    expect(report1.prunedSyncLogs).toBe(1); // 'log_expired_45d'
    expect(report1.prunedSnapshots).toBe(2); // 'snap_old_1' and 'snap_old_2'
    expect(report1.prunedSessions).toBeGreaterThanOrEqual(1); // 'sess_expired'

    // Verify Remaining Logs
    const remainingLogs = db.prepare('SELECT id FROM sync_logs').all() as any[];
    const logIds = remainingLogs.map(l => l.id);
    expect(logIds).not.toContain('log_expired_45d');
    expect(logIds).toContain('log_recent_15d');
    expect(logIds).toContain('log_fresh_today');

    // Verify Remaining Snapshots
    const remainingSnaps = db.prepare('SELECT id FROM stat_snapshots').all() as any[];
    const snapIds = remainingSnaps.map(s => s.id);
    expect(snapIds).not.toContain('snap_old_1');
    expect(snapIds).not.toContain('snap_old_2');
    expect(snapIds).toContain('snap_latest');
    // Account 2 sole snapshot was preserved despite being >90d
    expect(snapIds).toContain('snap_cf_sole_snapshot');

    // Idempotence test: executing again immediately should prune 0 records without errors
    const report2 = await runDatabaseMaintenance();
    expect(report2.prunedSyncLogs).toBe(0);
    expect(report2.prunedSnapshots).toBe(0);
    expect(report2.prunedSessions).toBe(0);
  });
});
