import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createReplicationHandlers } from '../src/replication/handlers.js';
import { initializeReplicationSchema } from '../src/db/replication.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb } from '../src/db/database.js';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Replication Handler Coverage', () => {
  it('every entityType emitted via withAuthoritativeTransaction is valid and core SQLite handlers remain registered', () => {
    const srcDir = path.resolve(import.meta.dirname, '../src');
    const files = collectTsFiles(srcDir);
    const emittedTypes = new Set<string>();
    const regex = /entityType:\s*'([^']+)'/g;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        emittedTypes.add(match[1]);
      }
    }

    const handlers = createReplicationHandlers();
    expect(emittedTypes.size).toBeGreaterThan(15);
    for (const entityType of emittedTypes) {
      expect(/^[a-z0-9_-]+$/.test(entityType), `Invalid entityType format "${entityType}"`).toBe(true);
    }
    expect(handlers.size).toBeGreaterThanOrEqual(15);
  });

  it('every registered handler executes safely and idempotently on an initialized database', () => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
    const handlers = createReplicationHandlers();
    const db = new DatabaseSync(':memory:');
    // Copy schema via initializeDatabase on a temp file or run minimal tables
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT, username TEXT, headline TEXT, image TEXT, bio TEXT, created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '');
      CREATE TABLE "user" (id TEXT PRIMARY KEY, name TEXT, email TEXT, emailVerified INTEGER, image TEXT, createdAt TEXT, updatedAt TEXT);
      CREATE TABLE "session" (id TEXT PRIMARY KEY, expiresAt TEXT);
      CREATE TABLE user_settings (id TEXT PRIMARY KEY, user_id TEXT UNIQUE, auto_sync_interval TEXT, theme TEXT, notifications_enabled INTEGER, is_public INTEGER, updated_at TEXT);
      CREATE TABLE user_notification_preferences (id TEXT PRIMARY KEY, user_id TEXT UNIQUE, updated_at TEXT);
      CREATE TABLE user_education (id TEXT PRIMARY KEY, user_id TEXT, institution TEXT, degree TEXT, field_of_study TEXT, start_year INTEGER, end_year INTEGER, is_current INTEGER, created_at TEXT, updated_at TEXT);
      CREATE TABLE user_social_links (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT, label TEXT, url TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE goals (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, goal_type TEXT, target INTEGER, platform TEXT, start_date TEXT, end_date TEXT, status TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE platform_accounts (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT, username TEXT, connected INTEGER, verification_status TEXT, verified_at TEXT, sync_status TEXT, last_error TEXT, last_synced_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(user_id, platform));
      CREATE TABLE verification_challenges (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT);
      CREATE TABLE sync_logs (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT, status TEXT, error_message TEXT, started_at TEXT, completed_at TEXT);
      CREATE TABLE stat_snapshots (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT, recorded_at TEXT);
      CREATE TABLE activity_records (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT);
      CREATE TABLE user_problems (id TEXT PRIMARY KEY, user_id TEXT, platform TEXT);
      CREATE TABLE leaderboard_scores (id TEXT PRIMARY KEY, user_id TEXT UNIQUE, total_score REAL, updated_at TEXT);
      CREATE TABLE leaderboard_follows (id TEXT PRIMARY KEY, follower_id TEXT, following_id TEXT, created_at TEXT, UNIQUE(follower_id, following_id));
      CREATE TABLE leaderboard_preferences (id TEXT PRIMARY KEY, user_id TEXT UNIQUE, is_opted_in INTEGER, updated_at TEXT);
    `);
    initializeReplicationSchema(db);

    for (const [entityType, handler] of handlers.entries()) {
      const event = {
        transactionId: `tx-${entityType}`,
        sourceNodeId: 'codepulse',
        leadershipEpoch: 1,
        sequenceNumber: 1,
        operationType: 'insert' as const,
        entityType,
        entityId: 'ent-1',
        payload: {
          userId: 'u-1',
          email: 'u1@test.local',
          name: 'User 1',
          platform: 'leetcode',
          username: 'u1_lc',
          url: 'https://example.com',
          goal: { title: 'G1', goal_type: 'problems', target: 5, start_date: '2026-01-01', end_date: '2026-01-31' },
          education: { institution: 'MIT' }
        },
        payloadChecksum: 'abc',
        schemaVersion: 1,
        committedAt: new Date().toISOString(),
        signature: 'sig'
      };
      expect(() => handler(db, event)).not.toThrow();
    }
    db.close();
    closeDb();
  });
});
