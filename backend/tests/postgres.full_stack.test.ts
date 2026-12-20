import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { acquirePostgresOwnership } from '../src/db/postgres-fencing.js';
import { createApp } from '../src/app.js';
import { LeaderboardService } from '../src/services/leaderboard.service.js';
import { runDatabaseMaintenance } from '../src/db/maintenance.js';
import { runAutoSyncCycle } from '../src/jobs/sync.job.js';

describe('Full-Stack PostgreSQL Integration (Settings, Leaderboard, Maintenance, SyncJob)', () => {
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';
  let server: http.Server | null = null;
  let baseUrl = '';
  const userId = 'pg_user_1';
  const user2Id = 'pg_user_2';
  let token1 = '';

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'codepulse-pg-full-'));
    const port = 15700 + Math.floor(Math.random() * 200);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port,
      persistent: false
    });
    await pg.initialise();
    await pg.start();

    const connectionString = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
    process.env.DATABASE_URL = connectionString;
    process.env.DB_DIALECT = 'postgres';
    process.env.NODE_ROLE = 'primary';
    process.env.NODE_ID = 'node-pg-full';
    process.env.REPLICATION_NODE_ID = 'node-pg-full';

    postgresAdapter.connect(connectionString);
    await postgresAdapter.runMigrations();

    const lease = await acquirePostgresOwnership(postgresAdapter.getPool(), 'node-pg-full', 60_000);
    process.env.REPLICATION_LEADERSHIP_EPOCH = String(lease.leadershipEpoch);
    process.env.REPLICATION_FENCING_TOKEN = lease.fencingToken;

    const jwtSecret = process.env.JWT_SECRET || 'codepulse_dev_ephemeral_jwt_secret_min_32_chars_ok';
    token1 = jwt.sign({ userId, email: 'pg1@codepulse.dev' }, jwtSecret, { expiresIn: '1h' });

    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, username, is_public, status) VALUES ($1, $2, $3, $4, 1, 'active')`,
      [userId, 'PG User One', 'pg1@codepulse.dev', 'pgone']
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, username, is_public, status) VALUES ($1, $2, $3, $4, 1, 'active')`,
      [user2Id, 'PG User Two', 'pg2@codepulse.dev', 'pgtwo']
    );
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, connected, is_verified, connection_status)
       VALUES ('pa_pg_1', $1, 'leetcode', 'pgone_lc', 1, 1, 'connected'),
              ('pa_pg_2', $2, 'leetcode', 'pgtwo_lc', 1, 1, 'connected')`,
      [userId, user2Id]
    );
    await postgresAdapter.query(
      `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, current_streak, longest_streak, active_days)
       VALUES ('ss_pg_1', 'pa_pg_1', $1, 'leetcode', 120, 60, 50, 10, 5, 12, 30),
              ('ss_pg_2', 'pa_pg_2', $2, 'leetcode', 80, 40, 30, 10, 3, 8, 20)`,
      [userId, user2Id]
    );

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server!.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  }, 60_000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir) {
      try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('executes Settings GET/PATCH/POST/DELETE routes against PostgreSQL', async () => {
    const authHeaders = {
      Authorization: `Bearer ${token1}`,
      'Content-Type': 'application/json'
    };

    const allRes = await fetch(`${baseUrl}/api/settings/all`, { headers: authHeaders });
    expect(allRes.status).toBe(200);
    const allJson = (await allRes.json()) as any;
    expect(allJson.success).toBe(true);
    expect(allJson.data.personal.username).toBe('pgone');

    const patchRes = await fetch(`${baseUrl}/api/settings/personal`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ name: 'PG Updated', bio: 'Postgres bio', location: 'India' })
    });
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as any;
    expect(patchJson.data.name).toBe('PG Updated');

    const eduRes = await fetch(`${baseUrl}/api/settings/education`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ institution: 'IIT Test', degree: 'B.Tech', graduation_year: '2026' })
    });
    expect(eduRes.status).toBe(201);
    const eduJson = (await eduRes.json()) as any;
    expect(eduJson.data.institution).toBe('IIT Test');

    const visRes = await fetch(`${baseUrl}/api/settings/visibility`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ country: 'India', college: 'IIT Test' })
    });
    expect(visRes.status).toBe(200);
  });

  it('executes LeaderboardService ranking, filtering, follow, and preferences in PostgreSQL', async () => {
    const lb = new LeaderboardService();
    const rec = await lb.recalculateAll();
    expect(rec.usersProcessed).toBeGreaterThanOrEqual(2);

    const rankings = await lb.getRankings({ category: 'global', viewerUserId: userId, page: 1, limit: 10 });
    expect(rankings.items.length).toBe(2);
    expect(rankings.items[0].user_id).toBe(userId);

    const follow = await lb.followDeveloper(userId, 'pgtwo');
    expect(follow.followed).toBe(true);

    const friends = await lb.getRankings({ category: 'friends', viewerUserId: userId, page: 1, limit: 10 });
    expect(friends.items.length).toBe(2);

    await lb.unfollowDeveloper(userId, 'pgtwo');
  });

  it('runs maintenance and scheduled sync cycle safely on PostgreSQL and skips on standby', async () => {
    const report = await runDatabaseMaintenance();
    expect(report.timestamp).toBeTruthy();

    process.env.NODE_ROLE = 'standby';
    const standbySync = await runAutoSyncCycle();
    expect(standbySync).toEqual({ skipped: true, reason: 'standby_or_unowned' });

    process.env.NODE_ROLE = 'primary';
    const primarySync = await runAutoSyncCycle();
    expect(primarySync).toEqual({ skipped: false });
  });
});
