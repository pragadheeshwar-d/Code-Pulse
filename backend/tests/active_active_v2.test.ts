import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { SyncJobService } from '../src/services/syncJob.service.js';
import { handleGatewayRequest } from '../../gateway-worker/src/index.js';

describe('CodePulse V2: Three-Server Active-Active & Cloudflare Gateway Suite', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let serverA: any;
  let serverB: any;
  let serverC: any;
  let portA: number;
  let portB: number;
  let portC: number;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-v2-aa-'));
    const pgPort = 16200 + Math.floor(Math.random() * 400);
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
    process.env.DEPLOYMENT_MODE = 'active-active';
    process.env.NODE_ROLE = 'active';
    process.env.ENABLE_AUTO_SYNC = 'false';

    await postgresAdapter.disconnect();
    pool = postgresAdapter.connect(dbUrl);
    for (const m of POSTGRES_MIGRATIONS) {
      await pool.query(m.sql);
    }

    process.env.NODE_ID = 'codepulse-a';
    serverA = createApp().listen(0);
    portA = serverA.address().port;

    process.env.NODE_ID = 'codepulse-b';
    serverB = createApp().listen(0);
    portB = serverB.address().port;

    process.env.NODE_ID = 'codepulse-c';
    serverC = createApp().listen(0);
    portC = serverC.address().port;
  }, 60_000);

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 300));
    if (serverA) serverA.close();
    if (serverB) serverB.close();
    if (serverC) serverC.close();
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('serves /health/ready=200 on all 3 active-active servers and executes cross-server concurrent writes', async () => {
    const [ra, rb, rc] = await Promise.all([
      fetch(`http://127.0.0.1:${portA}/health/ready`),
      fetch(`http://127.0.0.1:${portB}/health/ready`),
      fetch(`http://127.0.0.1:${portC}/health/ready`)
    ]);
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(200);
    expect(rc.status).toBe(200);
    expect((await ra.json()).mode).toBe('active-active');

    // Insert shared user + session
    const userId = 'usr_aa_1';
    const token = 'sess_aa_1';
    const now = new Date().toISOString();
    const exp = new Date(Date.now() + 3600_000).toISOString();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'AA User', 'aa@example.com', TRUE, $2, $2)`,
      [userId, now]
    );
    await pool.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ('s_aa_1', $1, $2, $3, $3, $4)`,
      [exp, token, now, userId]
    );

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    // Server B reads /api/auth/me & initializes users + user_settings
    const meB = await fetch(`http://127.0.0.1:${portB}/api/auth/me`, { headers });
    expect(meB.status).toBe(200);

    // Server C creates a goal while Server A reads /api/profile concurrently
    const [goalC, profA] = await Promise.all([
      fetch(`http://127.0.0.1:${portC}/api/goals`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: 'Active-Active Goal',
          goal_type: 'problems_solved',
          target: 50,
          start_date: '2026-12-01',
          end_date: '2026-12-31'
        })
      }),
      fetch(`http://127.0.0.1:${portA}/api/profile`, { headers })
    ]);
    expect(goalC.status).toBe(200);
    expect(profA.status).toBe(200);

    // Server A reads the goal created on Server C
    const goalsA = await fetch(`http://127.0.0.1:${portA}/api/goals`, { headers });
    expect(goalsA.status).toBe(200);
    const goalsBody = await goalsA.json();
    expect(goalsBody.data.some((g: any) => g.title === 'Active-Active Goal')).toBe(true);
  });

  it('deduplicates simultaneous POST /api/sync requests across Servers A, B, and C into one durable job', async () => {
    const userId = 'usr_aa_sync';
    const token = 'sess_aa_sync';
    const now = new Date().toISOString();
    const exp = new Date(Date.now() + 3600_000).toISOString();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'Sync User', 'syncaa@example.com', TRUE, $2, $2)`,
      [userId, now]
    );
    await pool.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ('s_aa_sync', $1, $2, $3, $3, $4)`,
      [exp, token, now, userId]
    );

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const [sA, sB, sC] = await Promise.all([
      fetch(`http://127.0.0.1:${portA}/api/sync`, { method: 'POST', headers, body: '{}' }),
      fetch(`http://127.0.0.1:${portB}/api/sync`, { method: 'POST', headers, body: '{}' }),
      fetch(`http://127.0.0.1:${portC}/api/sync`, { method: 'POST', headers, body: '{}' })
    ]);

    expect(sA.status).toBe(202);
    expect(sB.status).toBe(202);
    expect(sC.status).toBe(202);

    const [bA, bB, bC] = await Promise.all([sA.json(), sB.json(), sC.json()]);
    expect(bA.jobId).toBeTruthy();
    expect(bB.jobId).toBe(bA.jobId);
    expect(bC.jobId).toBe(bA.jobId);

    // Poll job status from Server B until background execution completes cleanly
    for (let i = 0; i < 30; i++) {
      const poll = await fetch(`http://127.0.0.1:${portB}/api/sync/${bA.jobId}`, { headers });
      expect(poll.status).toBe(200);
      const pollBody = await poll.json();
      if (pollBody.job?.status && pollBody.job.status !== 'queued' && pollBody.job.status !== 'running') {
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  });

  it('recovers expired sync job leases atomically without double-claiming active leases', async () => {
    const svc = new SyncJobService();
    const userId = 'usr_aa_lease';
    const expiredIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 300_000).toISOString();
    const nowIso = new Date().toISOString();

    await pool.query(
      `INSERT INTO sync_jobs (id, user_id, status, requested_at, started_at, attempts, worker_node_id, lease_expires_at)
       VALUES ('job_expired_1', $1, 'running', $2, $2, 1, 'codepulse-a', $3)`,
      [userId, nowIso, expiredIso]
    );
    await pool.query(
      `INSERT INTO sync_jobs (id, user_id, status, requested_at, started_at, attempts, worker_node_id, lease_expires_at)
       VALUES ('job_active_1', 'usr_aa_lease_2', 'running', $1, $1, 1, 'codepulse-a', $2)`,
      [nowIso, futureIso]
    );

    const claimedExpired = await svc.claimJob('job_expired_1');
    const claimedActive = await svc.claimJob('job_active_1');
    expect(claimedExpired).toBeTruthy();
    expect(claimedExpired?.claimToken).toBeTruthy();
    expect(claimedExpired?.claimGeneration).toBe(1);
    expect(claimedActive).toBeNull();

    // Simulate lease expiry and reclaim by the SAME worker_node_id -> new claimToken + generation=2
    await pool.query(`UPDATE sync_jobs SET lease_expires_at = $1 WHERE id = 'job_expired_1'`, [expiredIso]);
    const reclaimed = await svc.claimJob('job_expired_1');
    expect(reclaimed).toBeTruthy();
    expect(reclaimed?.claimToken).not.toBe(claimedExpired?.claimToken);
    expect(reclaimed?.claimGeneration).toBe(2);

    // Stale worker cannot renew, update platform status, or complete the job
    const staleRenew = await svc.renewJobLease('job_expired_1', claimedExpired!);
    const staleComplete = await svc.completeJob('job_expired_1', 'failed', 'stale', claimedExpired!);
    expect(staleRenew).toBe(false);
    expect(staleComplete).toBe(false);

    // Current claim owner can renew and complete cleanly
    const activeRenew = await svc.renewJobLease('job_expired_1', reclaimed!);
    const activeComplete = await svc.completeJob('job_expired_1', 'completed', null, reclaimed!);
    expect(activeRenew).toBe(true);
    expect(activeComplete).toBe(true);
  });

  it('Cloudflare gateway routes across live A/B/C, fails over on GET, and returns 503 when all fail', async () => {
    const env = {
      BACKEND_ORIGINS: `http://127.0.0.1:${portA},http://127.0.0.1:${portB},http://127.0.0.1:${portC}`,
      ALLOWED_ORIGINS: 'https://codepulse-tracker.vercel.app'
    };

    const req = new Request('https://gateway.example.com/health/ready', {
      method: 'GET',
      headers: { Origin: 'https://codepulse-tracker.vercel.app' }
    });
    const res = await handleGatewayRequest(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://codepulse-tracker.vercel.app');
    expect(res.headers.get('X-Gateway-Backend')).toBeTruthy();

    // All backends unreachable -> controlled 503
    const deadRes = await handleGatewayRequest(
      new Request('https://gateway.example.com/health/ready'),
      { BACKEND_ORIGINS: 'http://127.0.0.1:19999', REQUEST_TIMEOUT_MS: '500' }
    );
    expect(deadRes.status).toBe(503);
    const deadBody = await deadRes.json() as any;
    expect(deadBody.code).toBe('GATEWAY_ALL_BACKENDS_UNAVAILABLE');
  });
});
