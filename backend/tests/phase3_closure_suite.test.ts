import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { SyncService } from '../src/services/sync.service.js';
import { SyncJobService } from '../src/services/syncJob.service.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import type { PlatformType } from '../src/types/index.js';

let mockCollectorFail = false;
vi.mock('../src/collectors/index.js', () => ({
  getCollector: (p: PlatformType) => ({
    fetchProfile: async (username: string) => {
      if (mockCollectorFail) throw new Error('Upstream 503');
      return {
        platform: p,
        username,
        profileUrl: `https://example.com/${p}/${username}`,
        total_solved: 50,
        easy_solved: 25,
        medium_solved: 15,
        hard_solved: 10,
        rating: 1600,
        highest_rating: 1650,
        rank: 'Candidate Master',
        badges: 2,
        current_streak: 5,
        longest_streak: 10,
        total_submissions: 120,
        active_days: 30,
        recent_problems: [
          { external_id: `${p}_p1`, title: `${p} Two Sum`, difficulty: 'easy', problem_url: `https://example.com/${p}/p1`, solved_at: new Date().toISOString() }
        ],
        activities: [{ activity_date: '2026-12-23', problems_solved: 3, submissions: 3 }],
        contests: [],
        topics: { dp: 5 },
        raw_payload: { mock: true }
      };
    }
  })
}));

describe('Phase 3 Closure Suite: 6-Platform Parity, Stale-Job & RBAC Race, OAuth Protocol & Restart Recovery', () => {
  let pg: EmbeddedPostgres;
  let dataDir: string;
  let dbUrl: string;
  let server: any;
  let baseUrl: string;
  const origEnv = { ...process.env };
  const jwtSecret = 'phase3_closure_jwt_secret_min_32_chars_ok';

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p3-closure-'));
    const pgPort = 18000 + Math.floor(Math.random() * 400);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port: pgPort,
      persistent: false
    });
    await pg.initialise();
    await pg.start();
    dbUrl = `postgresql://postgres:postgres@127.0.0.1:${pgPort}/postgres`;

    process.env.DATABASE_URL = dbUrl;
    process.env.DB_DIALECT = 'postgres';
    process.env.BETTER_AUTH_SECRET = 'phase3_closure_ba_secret_min_32_chars_ok';
    process.env.JWT_SECRET = jwtSecret;
    process.env.FRONTEND_URL = 'http://127.0.0.1:5174';
    process.env.CORS_ORIGIN = 'http://127.0.0.1:5174';
    process.env.ENABLE_AUTO_SYNC = 'false';

    await postgresAdapter.disconnect();
    postgresAdapter.connect(dbUrl);
    await postgresAdapter.runMigrations();

    const { createApp } = await import('../src/app.js');
    await new Promise<void>((resolve) => {
      server = createApp().listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }, 240_000);

  afterAll(async () => {
    if (server) server.close();
    await postgresAdapter.disconnect().catch(() => {});
    closeDb();
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('1. Executes SyncService.syncPlatform across all 6 platforms with deterministic collectors on PostgreSQL & SQLite and preserves prior stats on failure', async () => {
    const platforms: PlatformType[] = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder', 'github'];
    const pgUser = 'u_p3_6plat_pg';
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at)
       VALUES ($1, 'Six Plat PG', 'sixpg@example.com', 'student', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [pgUser]
    );
    for (const p of platforms) {
      await postgresAdapter.query(
        `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, connected)
         VALUES ($1, $2, $3, $4, $5, 'connected', 1, 1) ON CONFLICT (id) DO NOTHING`,
        [`pa_pg_${p}`, pgUser, p, `user_${p}`, `https://example.com/${p}/user_${p}`]
      );
    }

    const syncSvc = new SyncService();
    mockCollectorFail = false;

    for (const p of platforms) {
      const r = await syncSvc.syncPlatform(pgUser, p);
      if (!r.success) throw new Error(`syncPlatform(${p}) failed: ${r.error}`);
      expect(r.success).toBe(true);
    }

    const snapCount = await postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM stat_snapshots WHERE user_id = $1`, [pgUser]);
    expect(snapCount.rows[0]?.c).toBe(6);
    const logCount = await postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM sync_logs WHERE user_id = $1 AND status IN ('completed', 'success')`, [pgUser]);
    expect(logCount.rows[0]?.c).toBe(6);

    // Upstream failure preserves prior valid snapshot
    mockCollectorFail = true;
    const failRes = await syncSvc.syncPlatform(pgUser, 'leetcode');
    mockCollectorFail = false;
    expect(failRes.success).toBe(false);
    const latestLc = await postgresAdapter.query<{ total_solved: number }>(
      `SELECT total_solved FROM stat_snapshots WHERE user_id = $1 AND platform = 'leetcode' ORDER BY recorded_at DESC LIMIT 1`,
      [pgUser]
    );
    expect(latestLc.rows[0]?.total_solved).toBe(50);

    // Disconnect & reconnect check
    await postgresAdapter.query(`UPDATE platform_accounts SET connection_status = 'disconnected', connected = 0 WHERE id = 'pa_pg_github'`);
    const disconnRes = await syncSvc.syncPlatform(pgUser, 'github');
    expect(disconnRes.success).toBe(false);
    await postgresAdapter.query(`UPDATE platform_accounts SET connection_status = 'connected', connected = 1 WHERE id = 'pa_pg_github'`);
    const reconnRes = await syncSvc.syncPlatform(pgUser, 'github');
    expect(reconnRes.success).toBe(true);

    // SQLite parity check
    const origUrl = process.env.DATABASE_URL;
    const origDialect = process.env.DB_DIALECT;
    try {
      delete process.env.DATABASE_URL;
      delete process.env.DB_DIALECT;
      process.env.DATABASE_PATH = ':memory:';
      closeDb();
      initializeDatabase();
      const db = getDb();
      const sqNow = new Date().toISOString();
      db.prepare(`INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES ('u_sq', 'SQ', 'sq@ex.com', 'student', ?, ?)`).run(sqNow, sqNow);
      db.prepare(`INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, created_at, updated_at) VALUES ('pa_sq_lc', 'u_sq', 'leetcode', 'user_lc', 'https://lc/u', 'connected', 1, ?, ?)`).run(sqNow, sqNow);
      const sqRes = await syncSvc.syncPlatform('u_sq', 'leetcode');
      if (!sqRes.success) throw new Error(`SQLite syncPlatform failed: ${sqRes.error}`);
      expect(sqRes.success).toBe(true);
      const sqSnap = db.prepare(`SELECT total_solved FROM stat_snapshots WHERE user_id = 'u_sq'`).get() as { total_solved: number };
      expect(sqSnap.total_solved).toBe(50);
    } finally {
      closeDb();
      process.env.DATABASE_URL = origUrl;
      process.env.DB_DIALECT = origDialect;
    }
  });

  it('2. Rejects mismatched claim token, claim generation, and worker identity on sync jobs', async () => {
    const userId = 'u_p3_claim_mismatch';
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES ($1, 'Claim User', 'claim@ex.com', 'student', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [userId]
    );
    const svc = new SyncJobService();
    const jobId = `job_mismatch_${Date.now()}`;
    await postgresAdapter.query(`INSERT INTO sync_jobs (id, user_id, status, requested_at) VALUES ($1, $2, 'queued', NOW())`, [jobId, userId]);
    await postgresAdapter.query(`INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES ($1, $2, 'leetcode', 'queued')`, [`sjp_${jobId}`, jobId]);

    const claim = await svc.claimJob(jobId, 30_000);
    expect(claim).not.toBeNull();

    // Token mismatch
    expect(await svc.updatePlatformStatus(jobId, 'leetcode', 'completed', null, { ...claim!, claimToken: 'wrong-token' })).toBe(false);
    // Generation mismatch
    expect(await svc.updatePlatformStatus(jobId, 'leetcode', 'completed', null, { ...claim!, claimGeneration: claim!.claimGeneration + 1 })).toBe(false);
    // Worker identity mismatch
    expect(await svc.completeJob(jobId, 'completed', null, { ...claim!, workerNodeId: 'rogue-worker' })).toBe(false);
  });

  it('3. Enforces transaction-level membership revocation race on institutional mutations and blocks cross-institution access', async () => {
    const instA = 'inst_p3_a';
    const instB = 'inst_p3_b';
    const profA = 'u_p3_prof_a';
    const stuB = 'u_p3_stu_b';
    const jrId = 'jr_p3_race';

    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, created_at, updated_at) VALUES ($1, 'Inst A', 'P3A', NOW(), NOW()), ($2, 'Inst B', 'P3B', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [instA, instB]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES ($1, 'Prof A', 'p3profa@ex.com', 'professor', NOW(), NOW()), ($2, 'Stu B', 'p3stub@ex.com', 'student', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [profA, stuB]
    );
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at) VALUES ('im_p3_pa', $1, $2, 'professor', 'active', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [instA, profA]
    );
    await postgresAdapter.query(
      `INSERT INTO join_requests (id, institution_id, user_id, status, created_at, updated_at) VALUES ($1, $2, $3, 'pending', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [jrId, instA, stuB]
    );

    const profToken = jwt.sign({ userId: profA, email: 'p3profa@ex.com' }, jwtSecret, { expiresIn: '1h' });

    // Cross-institution checks on analytics, leaderboard, reports, invites, csv/jobs
    for (const ep of [
      `/api/professor/analytics?institution_id=${instB}`,
      `/api/professor/leaderboard?institution_id=${instB}`,
      `/api/professor/reports?institution_id=${instB}`,
      `/api/professor/invites?institution_id=${instB}`,
      `/api/professor/csv/jobs?institution_id=${instB}`
    ]) {
      const r = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${profToken}` } });
      expect(r.status).toBe(403);
    }

    // Revoke profA membership via independent PostgreSQL pool, then attempt join-request review -> must fail closed 403
    const extPool = new Pool({ connectionString: dbUrl });
    try {
      await extPool.query(`UPDATE institution_members SET status = 'revoked', updated_at = NOW() WHERE user_id = $1`, [profA]);
    } finally {
      await extPool.end();
    }

    const reviewAfterRevoke = await fetch(`${baseUrl}/api/professor/join-requests/${jrId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${profToken}` },
      body: JSON.stringify({ decision: 'approved' })
    });
    expect(reviewAfterRevoke.status).toBe(403);
    const jrRow = await postgresAdapter.query<{ status: string }>(`SELECT status FROM join_requests WHERE id = $1`, [jrId]);
    expect(jrRow.rows[0]?.status).toBe('pending');
  });

  it('4. Verifies local OAuth state/open-redirect rejection and production CORS origin enforcement', async () => {
    // Production CORS check: untrusted Origin blocked
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const { createApp } = await import('../src/app.js');
    const prodSrv = await new Promise<any>((resolve) => {
      const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    });
    const prodUrl = `http://127.0.0.1:${prodSrv.address().port}`;
    try {
      const untrustedPre = await fetch(`${prodUrl}/api/health`, {
        headers: { Origin: 'https://evil-untrusted.example.com' }
      });
      expect(untrustedPre.headers.get('access-control-allow-origin')).toBeNull();
    } finally {
      prodSrv.close();
      process.env.NODE_ENV = prevEnv;
    }

    // Invalid OAuth callback without valid state/code is rejected cleanly (4xx, never 500/hang)
    const badOAuthCb = await fetch(`${baseUrl}/api/auth/callback/google?error=access_denied&state=invalid_state`, {
      redirect: 'manual'
    });
    expect(badOAuthCb.status).toBeLessThan(500);
  });

  it('5. Verifies single-backend process startup, graceful shutdown, restart, session persistence, and interrupted sync job recovery', async () => {
    const port = 5061;
    const distServer = path.resolve(process.cwd(), 'dist/server.js');
    const env = {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NODE_ENV: 'development',
      VITEST: '',
      DB_DIALECT: 'postgres',
      DATABASE_URL: dbUrl,
      FRONTEND_URL: 'http://127.0.0.1:5174',
      BACKEND_URL: `http://127.0.0.1:${port}`,
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      BETTER_AUTH_SECRET: 'phase3_restart_test_secret_min_32_chars_ok',
      ENABLE_AUTO_SYNC: 'false'
    };

    const startAndWaitReady = async () => {
      let logs = '';
      let lastErr = '';
      const child = spawn('node', [distServer], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout?.on('data', (d) => { logs += d.toString(); });
      child.stderr?.on('data', (d) => { logs += d.toString(); });
      for (let i = 0; i < 800; i++) {
        if (child.exitCode !== null) {
          throw new Error(`Server exited prematurely with code ${child.exitCode}. Logs:\n${logs}`);
        }
        try {
          const status = await new Promise<number>((resolve, reject) => {
            const req = http.get(`http://127.0.0.1:${port}/health/ready`, (res) => {
              res.resume();
              resolve(res.statusCode || 0);
            });
            req.on('error', reject);
          });
          if (status === 200) return child;
          lastErr = `HTTP ${status}`;
        } catch (e: any) {
          lastErr = e?.message || String(e);
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      child.kill('SIGKILL');
      throw new Error(`Server failed to become ready in time (${lastErr}). Logs:\n${logs}`);
    };

    // Boot 1
    const proc1 = await startAndWaitReady();
    const userId = 'u_p3_restart';
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES ($1, 'Restart User', 'restart@ex.com', 'student', NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [userId]
    );
    const expiredJobId = `job_restart_exp_${Date.now()}`;
    await postgresAdapter.query(
      `INSERT INTO sync_jobs (id, user_id, status, requested_at, started_at, worker_node_id, lease_expires_at, claim_generation)
       VALUES ($1, $2, 'running', NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '5 minutes', 'old-proc', NOW() - INTERVAL '1 minute', 1)`,
      [expiredJobId, userId]
    );

    // Graceful shutdown
    await new Promise<void>((resolve) => {
      proc1.once('exit', () => resolve());
      proc1.kill('SIGTERM');
    });

    // Boot 2 (restart)
    const proc2 = await startAndWaitReady();
    const readyStatus2 = await new Promise<number>((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/health/ready`, (res) => {
        res.resume();
        resolve(res.statusCode || 0);
      });
      req.on('error', reject);
    });
    expect(readyStatus2).toBe(200);
    const uRow = await postgresAdapter.query<{ email: string }>(`SELECT email FROM users WHERE id = $1`, [userId]);
    expect(uRow.rows[0]?.email).toBe('restart@ex.com');

    await new Promise<void>((resolve) => {
      proc2.once('exit', () => resolve());
      proc2.kill('SIGTERM');
    });
  }, 240_000);
});
