import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../src/db/database.js';
import { initializeDatabase } from '../src/db/schema.js';
import { getReplicationContext, withReplicatedTransaction } from '../src/db/replication.js';
import { LeaderboardService } from '../src/services/leaderboard.service.js';

describe('Phase 2 transactional outbox migrations', () => {
  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
  });

  afterAll(() => closeDb());

  it('rolls back application work and the journal together when work fails', () => {
    const db = getDb();
    expect(() => withReplicatedTransaction(db, getReplicationContext(), {
      operationType: 'insert',
      entityType: 'phase2-test',
      entityId: 'rollback',
      payload: { safe: true },
      schemaVersion: 1
    }, () => {
      db.prepare('INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('rollback-goal', 'user_default', 'rollback', 'problems_solved', 1, '2026-01-01', '2026-01-02', 'active', new Date().toISOString(), new Date().toISOString());
      throw new Error('forced failure');
    })).toThrow('forced failure');

    expect(db.prepare("SELECT COUNT(*) AS count FROM goals WHERE id = 'rollback-goal'").get()).toEqual({ count: 0 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM replication_outbox WHERE entity_id = 'rollback'").get()).toEqual({ count: 0 });
  });

  it('journals leaderboard preference and follow mutations without secrets', async () => {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare("INSERT OR IGNORE INTO users (id, name, email, username, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run('user_two', 'User Two', 'two@example.com', 'user_two', now, now);

    const service = new LeaderboardService();
    await service.updatePreferences('user_default', { country: 'India', visibility: 'public' });
    await service.followDeveloper('user_default', 'user_two');

    const events = db.prepare('SELECT entity_type, payload FROM replication_outbox ORDER BY sequence_number').all() as Array<{ entity_type: string; payload: string }>;
    expect(events.map((event) => event.entity_type)).toContain('leaderboard-preferences');
    expect(events.map((event) => event.entity_type)).toContain('leaderboard-follow');
    expect(events.every((event) => !/password|token|secret|api.?key|credential/i.test(event.payload))).toBe(true);
  });
});
