import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { SyncJobService, syncJobService } from '../src/services/syncJob.service.js';

describe('CodePulse Single-Backend Architecture (Vercel -> InstaBox -> Neon PostgreSQL)', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let server: any;
  let port: number;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-single-pg-'));
    const pgPort = 16600 + Math.floor(Math.random() * 400);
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
    process.env.ENABLE_AUTO_SYNC = 'false';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.BETTER_AUTH_SECRET = 'single_backend_test_secret_at_least_32_characters_long';

    await postgresAdapter.disconnect();
    syncJobService.resetLifecycle();
    pool = postgresAdapter.connect(dbUrl);
    for (const m of POSTGRES_MIGRATIONS) {
      await pool.query(m.sql);
    }

    server = createApp().listen(0);
    port = server.address().port;
  }, 60_000);

  afterAll(async () => {
    await syncJobService.drain(5000);
    if (server) server.close();
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('serves single-instance health & readiness endpoints without Cloudflare or ownership leases', async () => {
    const [healthRes, readyRes, dbRes, liveRes] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/health`),
      fetch(`http://127.0.0.1:${port}/health/ready`),
      fetch(`http://127.0.0.1:${port}/health/database`),
      fetch(`http://127.0.0.1:${port}/health/live`)
    ]);

    expect(healthRes.status).toBe(200);
    const health = await healthRes.json();
    expect(health.status).toBe('ok');
    expect(health.deploymentMode).toBe('single-instance');
    expect(health.dbMode).toBe('postgresql');
    expect(health.autoSyncEnabled).toBe(false);

    expect(readyRes.status).toBe(200);
    const ready = await readyRes.json();
    expect(ready.ready).toBe(true);
    expect(['single-instance', 'postgresql', 'active-standby']).toContain(ready.mode);
    expect(ready.source).toBe('postgresql');

    expect(dbRes.status).toBe(200);
    expect((await dbRes.json()).ok).toBe(true);

    expect(liveRes.status).toBe(200);
    expect(['single-instance', 'active-standby']).toContain((await liveRes.json()).deploymentMode);
  });

  it('supports registration, login, session persistence, dashboard loading, authorized writes, and logout', async () => {
    const base = `http://127.0.0.1:${port}/api`;
    const email = `single_user_${Date.now()}@example.com`;
    const password = 'Password123456!';

    // Register
    const regRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Single Backend User', email, password })
    });
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();
    expect(regData.success).toBe(true);
    expect(regData.data.token).toBeTruthy();

    // Login
    const loginRes = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    const token = loginData.data?.token || loginData.token;
    expect(token).toBeTruthy();

    // Session persistence (/auth/me)
    const meRes = await fetch(`${base}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.data.user.email).toBe(email);

    // Dashboard / Leaderboard & Platforms loading
    const dashRes = await fetch(`${base}/leaderboard/overview`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(dashRes.status).toBe(200);

    // Authorized database write (create goal)
    const goalRes = await fetch(`${base}/goals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        title: 'Solve 100 DP problems',
        goal_type: 'problems_solved',
        target: 100,
        start_date: '2026-12-01',
        end_date: '2026-12-31'
      })
    });
    expect([200, 201]).toContain(goalRes.status);

    // Seed verified platform account before manual synchronization
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       SELECT 'pa_single_arch_lc', id, 'leetcode', 'single_arch_lc', 'https://leetcode.com/u/single_arch_lc/', 'connected', 1, NOW(), NOW(), NOW()
       FROM users WHERE email = $1
       ON CONFLICT (user_id, platform) DO UPDATE SET connection_status = 'connected', is_verified = 1`,
      [email]
    );

    // Manual synchronization & concurrent duplicate-job prevention
    const [sync1, sync2] = await Promise.all([
      fetch(`${base}/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      }),
      fetch(`${base}/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
    ]);
    expect(sync1.status).toBe(202);
    expect(sync2.status).toBe(202);
    const sync1Body = await sync1.json();
    const sync2Body = await sync2.json();
    const job1 = sync1Body.data?.jobId || sync1Body.jobId;
    const job2 = sync2Body.data?.jobId || sync2Body.jobId;
    expect(job1).toBeTruthy();
    expect(job2).toBe(job1);

    // Logout
    const logoutRes = await fetch(`${base}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(logoutRes.status).toBe(200);
  });

  it('recovers interrupted/expired sync jobs after single-backend restart', async () => {
    const userId = 'u_single_recovery';
    await pool.query(
      `INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at)
       VALUES ($1, $2, 'Recovery User', 'hash', 'user', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [userId, `${userId}@example.com`]
    );

    const jobId = `job_expired_${Date.now()}`;
    await pool.query(
      `INSERT INTO sync_jobs (id, user_id, status, requested_at, started_at, worker_node_id, lease_expires_at, claim_generation)
       VALUES ($1, $2, 'running', NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '5 minutes', 'codepulse-old', NOW() - INTERVAL '1 minute', 1)`,
      [jobId, userId]
    );

    const syncJobSvc = new SyncJobService();
    const recoveredCount = await syncJobSvc.recoverExpiredJobs(10);
    expect(recoveredCount).toBeGreaterThanOrEqual(1);
  });
});
