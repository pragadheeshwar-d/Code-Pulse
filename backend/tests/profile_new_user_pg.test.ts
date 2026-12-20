import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { acquirePostgresOwnership, setPrimaryWriteEnabled } from '../src/db/postgres-fencing.js';
import { createApp } from '../src/app.js';

describe('GET /api/profile PostgreSQL New-User Default Settings Regression', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let server: any;
  let port: number;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-prof-reg-'));
    const pgPort = 15950 + Math.floor(Math.random() * 400);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port: pgPort,
      persistent: false
    });
    await pg.initialise();
    await pg.start();

    const dbUrl = `postgresql://postgres:postgres@127.0.0.1:${pgPort}/postgres`;
    process.env.DATABASE_URL = dbUrl;
    process.env.DB_DIALECT = 'postgres';
    process.env.NODE_ROLE = 'primary';
    process.env.NODE_ID = 'codepulse';
    process.env.REPLICATION_NODE_ID = 'codepulse';
    process.env.REPLICATION_FENCING_TOKEN = 'test-fencing-token-profile';
    process.env.JWT_SECRET = 'codepulse_dev_secret_key_change_in_production_32chars';

    await postgresAdapter.disconnect();
    pool = postgresAdapter.connect(dbUrl);
    for (const m of POSTGRES_MIGRATIONS) {
      await pool.query(m.sql);
    }
    const lease = await acquirePostgresOwnership(pool, 'codepulse', 60_000, process.env.REPLICATION_FENCING_TOKEN);
    process.env.REPLICATION_LEADERSHIP_EPOCH = String(lease.leadershipEpoch);
    setPrimaryWriteEnabled(true);

    const app = createApp();
    server = app.listen(0);
    port = server.address().port;
  }, 60_000);

  afterAll(async () => {
    if (server) server.close();
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('initializes default user_settings safely on concurrent GET /api/profile for a new Better Auth user in PostgreSQL', async () => {
    const userId = 'usr_new_pg_1';
    const sessionToken = 'sess_tok_new_pg_1';
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, TRUE, $4, $5)`,
      [userId, 'New PG User', 'newpg@example.com', now, now]
    );
    await pool.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['sess_new_pg_1', expiresAt, sessionToken, now, now, userId]
    );

    // Fire 2 concurrent GET /api/profile requests when neither users nor user_settings row exists yet
    const [r1, r2] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/profile`, { headers: { Authorization: `Bearer ${sessionToken}` } }),
      fetch(`http://127.0.0.1:${port}/api/profile`, { headers: { Authorization: `Bearer ${sessionToken}` } })
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const b1 = await r1.json();
    const b2 = await r2.json();
    expect(b1.success).toBe(true);
    expect(b1.data.settings.user_id).toBe(userId);
    expect(b2.data.settings.user_id).toBe(userId);

    // Also verify GET /api/auth/me works cleanly in PostgreSQL mode
    const meRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${sessionToken}` }
    });
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.success).toBe(true);
    expect(meBody.data.user.id).toBe(userId);
    expect(meBody.data.settings.user_id).toBe(userId);

    // Also verify GET /api/platforms with a connected platform + snapshot + activity record
    await pool.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, connection_status, is_verified, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'newpg_lc', 'connected', 1, $3, $3)`,
      ['pa_new_pg_1', userId, now]
    );
    await pool.query(
      `INSERT INTO stat_snapshots (id, user_id, platform_account_id, platform, total_solved, easy_solved, medium_solved, hard_solved, recorded_at)
       VALUES ($1, $2, $3, 'leetcode', 42, 20, 15, 7, $4)`,
      ['snap_new_pg_1', userId, 'pa_new_pg_1', now]
    );
    await pool.query(
      `INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved, submissions)
       VALUES ($1, $2, 'leetcode', '2026-12-20', 2, 3)`,
      ['act_new_pg_1', userId]
    );

    const platRes = await fetch(`http://127.0.0.1:${port}/api/platforms`, {
      headers: { Authorization: `Bearer ${sessionToken}` }
    });
    expect(platRes.status).toBe(200);
    const platBody = await platRes.json();
    expect(platBody.success).toBe(true);
    const lc = platBody.data.find((p: any) => p.platform === 'leetcode');
    expect(lc?.connected).toBe(true);
    expect(lc?.stats?.total_solved).toBe(42);
  });
});
