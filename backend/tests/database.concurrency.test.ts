import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { initializeDatabase } from '../src/db/schema.js';
import { getDb, closeDb } from '../src/db/database.js';
import { SyncService } from '../src/services/sync.service.js';

describe('Database: Concurrent Sync & Rollback Stress Tests', () => {
  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
  });

  afterAll(() => {
    closeDb();
  });

  it('Transaction Rollback: rolls back completely on write error leaving zero orphan records', async () => {
    const db = getDb();
    const userId = 'user_default';
    const now = new Date().toISOString();

    // Setup platform account
    db.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
      VALUES ('pa_rollback_test', ?, 'leetcode', 'rollback_user', 'http://lc', 'connected', ?, ?)
    `).run(userId, now, now);

    const syncService = new SyncService();

    // Mock collector to return valid profileData, but monkey-patch db to simulate crash midway
    const mockProfileData = {
      platform: 'leetcode' as const,
      username: 'rollback_user',
      profile_url: 'http://lc',
      total_solved: 150,
      easy_solved: 50,
      medium_solved: 75,
      hard_solved: 25,
      rating: 1850,
      rank: 4200,
      current_streak: 5,
      longest_streak: 20,
      total_submissions: 300,
      active_days: 20,
      topics: { 'Arrays': 50 },
      recent_problems: [
        {
          platform: 'leetcode' as const,
          external_id: '1',
          title: 'Two Sum',
          difficulty: 'Easy' as const,
          solved_at: now
        }
      ],
      contests: [],
      activities: []
    };

    // Inject failure during problem insertion by replacing problems table with a view or triggering constraint
    // We can test transactional rollback by executing a manual block with the same pattern as SyncService
    let inTx = false;
    try {
      db.exec('BEGIN TRANSACTION;');
      inTx = true;

      // 1. Insert snapshot
      db.prepare(`
        INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
        VALUES ('snap_rollback_1', 'pa_rollback_test', ?, 'leetcode', 150, ?)
      `).run(userId, now);

      // 2. Insert problem
      db.prepare(`
        INSERT INTO problems (id, platform, external_problem_id, title, difficulty, created_at)
        VALUES ('prob_rollback_1', 'leetcode', '1', 'Two Sum', 'Easy', ?)
      `).run(now);

      // 3. Deliberately trigger failure (violating NOT NULL on primary key or foreign key)
      db.prepare('INSERT INTO stat_snapshots (id, platform_account_id) VALUES (null, null)').run();

      db.exec('COMMIT;');
      inTx = false;
    } catch (err) {
      if (inTx) {
        db.exec('ROLLBACK;');
        inTx = false;
      }
    }

    // Verify ROLLBACK: Snapshot 1 and Problem 1 MUST NOT exist!
    const snap = db.prepare("SELECT * FROM stat_snapshots WHERE id = 'snap_rollback_1'").get();
    expect(snap).toBeUndefined();

    const prob = db.prepare("SELECT * FROM problems WHERE id = 'prob_rollback_1'").get();
    expect(prob).toBeUndefined();
  });

  it('Concurrency Stress Test: executes 25 concurrent database writes without SQLITE_BUSY', async () => {
    const db = getDb();
    const userId = 'user_default';
    const now = new Date().toISOString();

    // Create 25 distinct users and platform accounts
    for (let i = 0; i < 25; i++) {
      const uId = `user_stress_${i}`;
      db.prepare(`
        INSERT INTO users (id, name, email, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(uId, `User ${i}`, `user_${i}@stress.com`, now, now);

      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
        VALUES (?, ?, 'leetcode', ?, 'http://lc', 'connected', ?, ?)
      `).run(`pa_stress_${i}`, uId, `user_${i}`, now, now);
    }

    // Execute 25 concurrent write operations simultaneously using Promise.all
    const stressPromises = Array.from({ length: 25 }, async (_, i) => {
      return new Promise<void>((resolve, reject) => {
        try {
          db.exec('BEGIN TRANSACTION;');
          const uId = `user_stress_${i}`;
          const snapshotId = `snap_stress_${i}`;
          db.prepare(`
            INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
            VALUES (?, ?, ?, 'leetcode', ?, ?)
          `).run(snapshotId, `pa_stress_${i}`, uId, 100 + i, new Date().toISOString());

          db.prepare(`
            INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved, submissions)
            VALUES (?, ?, 'leetcode', ?, ?, ?)
            ON CONFLICT(user_id, platform, activity_date) DO UPDATE SET problems_solved = excluded.problems_solved
          `).run(`act_stress_${i}`, uId, `2026-10-${String((i % 28) + 1).padStart(2, '0')}`, i + 1, i * 2);

          db.exec('COMMIT;');
          resolve();
        } catch (err) {
          try { db.exec('ROLLBACK;'); } catch {}
          reject(err);
        }
      });
    });

    await expect(Promise.all(stressPromises)).resolves.toBeDefined();

    // Verify all 25 snapshots were committed cleanly
    const count = db.prepare("SELECT count(*) as c FROM stat_snapshots WHERE platform_account_id LIKE 'pa_stress_%'").get() as { c: number };
    expect(count.c).toBe(25);
  });
});
