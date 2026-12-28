import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { JWT_SECRET } from '../src/middleware/auth.middleware.js';
import { syncJobService, SyncAdmissionError } from '../src/services/syncJob.service.js';
import { SyncService } from '../src/services/sync.service.js';
import { getSyncPolicyConfig } from '../src/config/sync-policy.js';
import { runAutoSyncCycle } from '../src/jobs/sync.job.js';
import { platformCircuitBreaker } from '../src/collectors/circuit-breaker.js';
import { classifyCollectorError } from '../src/collectors/base.collector.js';
import { GitHubCollector } from '../src/collectors/github.collector.js';
import { ALL_SUPPORTED_PLATFORMS } from '../src/types/index.js';

const execFileAsync = promisify(execFile);

describe('Phase 4 Synchronization Engine, 6-Platform, Cooldown/Quota & Two-Process Suite', () => {
  let pgServer: EmbeddedPostgres;
  let pgDir: string;
  let server: http.Server;
  let baseUrl: string;
  let databaseUrl: string;
  const port = 15560 + Math.floor(Math.random() * 200);

  const userId = 'p4_user_1';
  const userEmail = 'p4_user_1@example.com';
  let userToken: string;

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p4-sync-'));
    pgServer = new EmbeddedPostgres({
      databaseDir: path.join(pgDir, 'pgdata'),
      user: 'postgres',
      password: 'password',
      port,
      persistent: false
    });
    await pgServer.initialise();
    await pgServer.start();

    databaseUrl = `postgresql://postgres:password@127.0.0.1:${port}/postgres`;
    process.env.DATABASE_URL = databaseUrl;
    process.env.DB_DIALECT = 'postgres';
    process.env.ENABLE_AUTO_SYNC = 'false';
    process.env.SYNC_COOLDOWN_HOURS = '6';
    process.env.MAX_USER_SYNCS_PER_DAY = '4';
    delete process.env.DATABASE_PATH;

    postgresAdapter.connect(databaseUrl);
    await postgresAdapter.runMigrations();
    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, $4, $4) ON CONFLICT (id) DO NOTHING`,
      [userId, 'Phase4 Student', userEmail, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at)
       VALUES ($1, $2, $3, '', 'student', $1, $4, $4) ON CONFLICT (id) DO NOTHING`,
      [userId, 'Phase4 Student', userEmail, now]
    );

    // Seed all 6 platforms as connected & verified, plus 1 disconnected platform on another user
    for (const plat of ALL_SUPPORTED_PLATFORMS) {
      await postgresAdapter.query(
        `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'connected', 1, $6, $6, $6)
         ON CONFLICT (user_id, platform) DO UPDATE SET connection_status = 'connected', is_verified = 1`,
        [`pa_${userId}_${plat}`, userId, plat, `handle_${plat}`, `https://example.com/${plat}`, now]
      );
    }

    userToken = jwt.sign({ userId, email: userEmail, name: 'Phase4 Student' }, JWT_SECRET, { expiresIn: '1h' });
  }, 120000);

  afterAll(async () => {
    await syncJobService.drain(2000);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await postgresAdapter.disconnect();
    await pgServer.stop();
    try {
      fs.rmSync(pgDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup
    }
  });

  it('1. validates sync policy at startup and keeps auto-sync disabled', async () => {
    const policy = getSyncPolicyConfig();
    expect(policy.enableAutoSync).toBe(false);
    expect(policy.cooldownHours).toBe(6);
    expect(policy.maxUserSyncsPerDay).toBe(4);

    const autoRes = await runAutoSyncCycle();
    expect(autoRes.skipped).toBe(true);
    expect(autoRes.reason).toBe('manual_only');

    const prev = process.env.SYNC_COOLDOWN_HOURS;
    process.env.SYNC_COOLDOWN_HOURS = '-1';
    expect(() => getSyncPolicyConfig()).toThrow(/SYNC_COOLDOWN_HOURS/);
    process.env.SYNC_COOLDOWN_HOURS = prev;
  });

  it('2. exposes /api/sync/eligibility with all 6 verified platforms and enforces 6h cooldown + 4/day quota atomically', async () => {
    let releaseFirstSync!: () => void;
    const firstSyncGate = new Promise<void>((resolve) => {
      releaseFirstSync = resolve;
    });
    const spy = vi.spyOn(SyncService.prototype, 'syncPlatform').mockImplementation(async () => {
      await firstSyncGate;
      return { success: true, snapshotChanged: false };
    });

    const eligRes = await fetch(`${baseUrl}/api/sync/eligibility`, {
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const eligBody: any = await eligRes.json();
    expect(eligRes.status).toBe(200);
    expect(eligBody.data.eligible).toBe(true);
    expect(eligBody.data.reason).toBe('ELIGIBLE');
    expect(eligBody.data.remainingDailyQuota).toBe(4);
    expect(eligBody.data.connectedPlatforms).toEqual([...ALL_SUPPORTED_PLATFORMS]);

    // First sync accepted
    const sync1 = await fetch(`${baseUrl}/api/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const sync1Body: any = await sync1.json();
    expect(sync1.status).toBe(202);
    expect(sync1Body.platforms).toEqual([...ALL_SUPPORTED_PLATFORMS]);

    // Immediate duplicate returns active job idempotently
    const dup = await fetch(`${baseUrl}/api/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const dupBody: any = await dup.json();
    expect(dup.status).toBe(202);
    expect(dupBody.alreadyActive).toBe(true);
    expect(dupBody.jobId).toBe(sync1Body.jobId);

    // Release sync gate and wait for job completion
    releaseFirstSync();
    await new Promise((r) => setTimeout(r, 250));

    // Subsequent sync within 6h cooldown is rejected with 429 + Retry-After
    const syncCooldown = await fetch(`${baseUrl}/api/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const syncCooldownBody: any = await syncCooldown.json();
    expect(syncCooldown.status).toBe(429);
    expect(syncCooldownBody.code).toBe('COOLDOWN_ACTIVE');
    expect(Number(syncCooldown.headers.get('retry-after'))).toBeGreaterThan(0);

    // Individual platform sync also cannot bypass cooldown
    const singleBypass = await fetch(`${baseUrl}/api/sync/leetcode`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const singleBypassBody: any = await singleBypass.json();
    expect(singleBypass.status).toBe(429);
    expect(singleBypassBody.code).toBe('COOLDOWN_ACTIVE');

    // Simulate 3 more eligible syncs spaced 6h apart using controlled nowMs (total 4 in 24h)
    const baseMs = Date.now();
    for (let i = 1; i <= 3; i++) {
      const tMs = baseMs + i * (6 * 3600 * 1000 + 5000);
      const j = await syncJobService.enqueueSyncJob(userId, { nowMs: tMs, strictPlatformCheck: true });
      expect(j.alreadyActive).toBe(false);
      await new Promise((r) => setTimeout(r, 150));
    }

    // 5th sync at 24h - 1h (still within 24h window of 1st sync, even though >6h after 4th? Wait: 3*6h=18h, +6h=24h; test at 23h50m with 5th attempt using separate user for clean 24h quota check)
    const quotaUser = 'p4_quota_user';
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'Q', 'q@example.com', true, $2, $2) ON CONFLICT DO NOTHING`,
      [quotaUser, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ($1, 'Q', 'q@example.com', '', 'student', $1, $2, $2) ON CONFLICT DO NOTHING`,
      [quotaUser, now]
    );
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'qlc', 'https://leetcode.com/u/qlc/', 'connected', 1, $3, $3, $3) ON CONFLICT DO NOTHING`,
      [`pa_${quotaUser}_lc`, quotaUser, now]
    );
    // Insert 4 admissions within the last 23 hours, with the most recent 6.1 hours ago
    for (let i = 0; i < 4; i++) {
      const admTime = new Date(baseMs - (20 - i * 4.5) * 3600 * 1000).toISOString();
      const jid = `job_q_${i}`;
      await postgresAdapter.query(
        `INSERT INTO sync_jobs (id, user_id, status, request_type, requested_at) VALUES ($1, $2, 'completed', 'regular', $3)`,
        [jid, quotaUser, admTime]
      );
      await postgresAdapter.query(
        `INSERT INTO sync_admissions (id, user_id, job_id, request_type, admitted_at) VALUES ($1, $2, $3, 'regular', $4)`,
        [`adm_q_${i}`, quotaUser, jid, admTime]
      );
    }
    await expect(
      syncJobService.enqueueSyncJob(quotaUser, { nowMs: baseMs, strictPlatformCheck: true })
    ).rejects.toMatchObject({ code: 'DAILY_QUOTA_EXHAUSTED', httpStatus: 429 });

    spy.mockRestore();
  });

  it('3. enforces initial sync abuse controls (no unlink/relink bypass) and excludes unverified/disconnected platforms', async () => {
    const spy = vi.spyOn(SyncService.prototype, 'syncPlatform').mockResolvedValue({ success: true, snapshotChanged: false });
    const u2 = 'p4_init_user';
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'I', 'i@example.com', true, $2, $2) ON CONFLICT DO NOTHING`,
      [u2, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ($1, 'I', 'i@example.com', '', 'student', $1, $2, $2) ON CONFLICT DO NOTHING`,
      [u2, now]
    );
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       VALUES ($1, $2, 'codeforces', 'cf_user', 'https://codeforces.com/profile/cf_user', 'connected', 1, $3, $3, $3),
              ($4, $2, 'codechef', 'cc_unverified', 'https://www.codechef.com/users/cc_unverified', 'connected', 0, NULL, $3, $3)`,
      [`pa_${u2}_cf`, u2, now, `pa_${u2}_cc`]
    );

    const initJob = await syncJobService.enqueueSyncJob(u2, { requestType: 'initial', platform: 'codeforces' });
    expect(initJob.platforms).toEqual(['codeforces']);
    await new Promise((r) => setTimeout(r, 150));

    // Re-triggering initial sync for same platform/username is blocked
    await expect(
      syncJobService.enqueueSyncJob(u2, { requestType: 'initial', platform: 'codeforces' })
    ).rejects.toMatchObject({ code: 'INITIAL_SYNC_NOT_ELIGIBLE', httpStatus: 429 });

    // Unverified platform cannot be synced
    await expect(
      syncJobService.enqueueSyncJob(u2, { requestType: 'initial', platform: 'codechef' })
    ).rejects.toMatchObject({ code: 'NO_VERIFIED_PLATFORMS', httpStatus: 400 });

    spy.mockRestore();
  });

  it('4. verifies circuit breaker isolation, collector error classification, and GitHub metric separation', async () => {
    platformCircuitBreaker.reset();
    expect(classifyCollectorError({ httpStatus: 404, message: 'User not found' }).retryable).toBe(false);
    expect(classifyCollectorError({ httpStatus: 429, message: 'Rate limited', retryAfterSeconds: 30 }).outcome).toBe('RATE_LIMITED');

    // Trip circuit breaker for codechef only
    await platformCircuitBreaker.recordFailure('codechef', { retryAfterSeconds: 45, transient: true });
    const ccState = await platformCircuitBreaker.canExecute('codechef');
    expect(ccState.allowed).toBe(false);
    expect(ccState.state).toBe('open');

    // Unrelated platforms remain healthy
    const cfState = await platformCircuitBreaker.canExecute('codeforces');
    expect(cfState.allowed).toBe(true);
    await platformCircuitBreaker.recordSuccess('codechef');
    expect((await platformCircuitBreaker.canExecute('codechef')).allowed).toBe(true);

    // Verify GitHubCollector keeps total_solved = 0 (contributions_only)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      const s = String(url);
      if (s.includes('api.github.com/users/')) {
        return new Response(JSON.stringify({ login: 'octocat', public_repos: 12, followers: 5, following: 2 }), { status: 200 });
      }
      return new Response('<html></html>', { status: 200 });
    });
    const gh = new GitHubCollector();
    const ghProfile = await gh.fetchProfile('octocat');
    expect(ghProfile.platform).toBe('github');
    expect(ghProfile.total_solved).toBe(0);
    expect(ghProfile.raw_metadata?.metricScope).toBe('contributions_only');
    fetchMock.mockRestore();
  });

  it('5. verifies two independent OS processes sharing PostgreSQL: shared job/quota & stale-worker durable write fencing', async () => {
    const u3 = 'p4_two_proc_user';
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'TP', 'tp@example.com', true, $2, $2) ON CONFLICT DO NOTHING`,
      [u3, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ($1, 'TP', 'tp@example.com', '', 'student', $1, $2, $2) ON CONFLICT DO NOTHING`,
      [u3, now]
    );
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'tp_lc', 'https://leetcode.com/u/tp_lc/', 'connected', 1, $3, $3, $3) ON CONFLICT DO NOTHING`,
      [`pa_${u3}_lc`, u3, now]
    );

    // Process 1 (current test process) inserts a queued job
    const jobId = 'job_twoproc_1';
    await postgresAdapter.query(
      `INSERT INTO sync_jobs (id, user_id, status, request_type, requested_at, attempts) VALUES ($1, $2, 'queued', 'regular', $3, 0)`,
      [jobId, u3, now]
    );
    await postgresAdapter.query(
      `INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES ($1, $2, 'leetcode', 'queued')`,
      [`${jobId}_leetcode`, jobId]
    );
    await postgresAdapter.query(
      `INSERT INTO sync_admissions (id, user_id, job_id, request_type, admitted_at) VALUES ($1, $2, $3, 'regular', $4)`,
      [`adm_tp_1`, u3, jobId, now]
    );

    // Launch a genuine second Node.js OS process connected to the same PostgreSQL DB
    const scriptPath = path.join(pgDir, 'proc_b.mjs');
    fs.writeFileSync(
      scriptPath,
      `
      import { postgresAdapter } from ${JSON.stringify(pathToFileURL(path.resolve('src/db/adapter/postgres.adapter.ts')).href)};
      import { syncJobService } from ${JSON.stringify(pathToFileURL(path.resolve('src/services/syncJob.service.ts')).href)};

      postgresAdapter.connect(process.env.DATABASE_URL);
      const elig = await syncJobService.getSyncEligibility(${JSON.stringify(u3)});
      const dup = await syncJobService.enqueueSyncJob(${JSON.stringify(u3)}, { strictPlatformCheck: true });
      const claimB = await syncJobService.claimJob(${JSON.stringify(jobId)}, 60000);
      console.log(JSON.stringify({ elig, dup, claimB }));
      await postgresAdapter.disconnect();
      `,
      'utf8'
    );

    const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', scriptPath], {
      cwd: path.resolve('.'),
      env: { ...process.env, DATABASE_URL: databaseUrl, DB_DIALECT: 'postgres', NODE_ID: 'codepulse1' },
      timeout: 20000
    });
    const procB = JSON.parse(stdout.trim().split('\n').pop()!);
    expect(procB.elig.reason).toBe('SYNC_ALREADY_RUNNING');
    expect(procB.elig.activeJobId).toBe(jobId);
    expect(procB.dup.alreadyActive).toBe(true);
    expect(procB.dup.jobId).toBe(jobId);
    expect(procB.claimB.claimGeneration).toBe(1);

    // Now simulate Process A attempting a fenced durable write with a STALE claim (wrong generation/token)
    const syncSvc = new SyncService();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            matchedUser: {
              username: 'tp_lc',
              profile: { ranking: 100 },
              submitStats: { acSubmissionNum: [{ difficulty: 'All', count: 50, submissions: 80 }] },
              userCalendar: { streak: 3, totalActiveDays: 10, submissionCalendar: '{}' },
              tagProblemCounts: { advanced: [], intermediate: [], fundamental: [] }
            },
            userContestRanking: null,
            recentAcSubmissionList: []
          }
        }),
        { status: 200 }
      )
    );
    const staleRes = await syncSvc.syncPlatform(u3, 'leetcode', {
      claim: {
        jobId,
        claimToken: 'stale-token-from-proc-a',
        claimGeneration: 0,
        workerNodeId: 'codepulse'
      }
    });
    expect(staleRes.success).toBe(false);
    expect(staleRes.error).toBe('STALE_WORKER_FENCED');

    // Verify zero stat_snapshots were written by the stale worker
    const snapRes = await postgresAdapter.query(`SELECT COUNT(*)::int AS cnt FROM stat_snapshots WHERE user_id = $1`, [u3]);
    expect(Number(snapRes.rows[0].cnt)).toBe(0);
    fetchMock.mockRestore();
  });

  it('6. runs controlled 10 / 50 / 100 concurrent admission benchmark', async () => {
    const levels = [10, 50, 100];
    const results: Array<{ concurrency: number; durationMs: number; accepted: number; rejected: number }> = [];
    const spy = vi.spyOn(SyncService.prototype, 'syncPlatform').mockResolvedValue({ success: true, snapshotChanged: false });

    for (const n of levels) {
      const uid = `bench_u_${n}`;
      const now = new Date().toISOString();
      await postgresAdapter.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $1, $2, true, $3, $3) ON CONFLICT DO NOTHING`,
        [uid, `${uid}@example.com`, now]
      );
      await postgresAdapter.query(
        `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ($1, $1, $2, '', 'student', $1, $3, $3) ON CONFLICT DO NOTHING`,
        [uid, `${uid}@example.com`, now]
      );
      await postgresAdapter.query(
        `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
         VALUES ($1, $2, 'leetcode', 'blc', 'https://leetcode.com/u/blc/', 'connected', 1, $3, $3, $3) ON CONFLICT DO NOTHING`,
        [`pa_${uid}_lc`, uid, now]
      );

      const t0 = performance.now();
      const settled = await Promise.allSettled(
        Array.from({ length: n }, () => syncJobService.enqueueSyncJob(uid, { strictPlatformCheck: true }))
      );
      const durationMs = Number((performance.now() - t0).toFixed(2));
      const accepted = settled.filter((s) => s.status === 'fulfilled' && !s.value.alreadyActive).length;
      const deduped = settled.filter((s) => s.status === 'fulfilled' && s.value.alreadyActive).length;
      const rejected = settled.filter((s) => s.status === 'rejected').length;
      expect(accepted).toBe(1);
      expect(accepted + deduped + rejected).toBe(n);
      results.push({ concurrency: n, durationMs, accepted, rejected });
      await new Promise((r) => setTimeout(r, 100));
    }

    const logDir = path.resolve('..', 'implementation-reports', 'codepulse-v2', 'phase-04', 'evidence');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, 'phase4-benchmark.log'), JSON.stringify({ results }, null, 2), 'utf8');
    spy.mockRestore();
  });
});
