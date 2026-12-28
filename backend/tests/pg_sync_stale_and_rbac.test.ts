import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { SyncJobService } from '../src/services/syncJob.service.js';
import { SyncService } from '../src/services/sync.service.js';
import type { PlatformType } from '../src/types/index.js';

describe('PostgreSQL Sync Parity, Stale-Job Persistence Protection & Institutional RBAC', () => {
  let pg: EmbeddedPostgres;
  let dataDir: string;
  let dbUrl: string;
  let server: any;
  let baseUrl: string;
  const origEnv = { ...process.env };
  const jwtSecret = 'pg_sync_rbac_test_jwt_secret_min_32_chars';

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-pg-sync-rbac-'));
    const pgPort = 17500 + Math.floor(Math.random() * 400);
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
    process.env.BETTER_AUTH_SECRET = 'pg_sync_rbac_ba_secret_min_32_chars_ok';
    process.env.JWT_SECRET = jwtSecret;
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
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('1. Persists all 6 platforms (leetcode, codechef, codeforces, geeksforgeeks, atcoder, github) in PostgreSQL and preserves prior stats on failure', async () => {
    const userId = 'u_pg_parity_6p';
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at)
       VALUES ($1, 'Parity User', 'parity@example.com', 'student', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [userId]
    );

    const platforms: PlatformType[] = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder', 'github'];
    for (const p of platforms) {
      const paId = `pa_${userId}_${p}`;
      await postgresAdapter.query(
        `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, connected)
         VALUES ($1, $2, $3, $4, $5, 'connected', 1, 1)`,
        [paId, userId, p, `handle_${p}`, `https://example.com/${p}/handle_${p}`]
      );
      await postgresAdapter.query(
        `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, recorded_at)
         VALUES ($1, $2, $3, $4, 42, 20, 15, 7, NOW())`,
        [`ss_${userId}_${p}`, paId, userId, p]
      );
    }

    // Verify all 6 platforms have persisted accounts and snapshots
    const paRes = await postgresAdapter.query<{ platform: string }>(
      `SELECT platform FROM platform_accounts WHERE user_id = $1 AND connection_status = 'connected'`,
      [userId]
    );
    expect(paRes.rows.map((r) => r.platform).sort()).toEqual([...platforms].sort());

    const ssRes = await postgresAdapter.query<{ platform: string; total_solved: number }>(
      `SELECT platform, total_solved FROM stat_snapshots WHERE user_id = $1`,
      [userId]
    );
    expect(ssRes.rows.length).toBe(6);
    expect(ssRes.rows.every((r) => r.total_solved === 42)).toBe(true);

    // Simulate upstream sync failure on leetcode: prior valid snapshot remains intact
    const syncSvc = new SyncService();
    const res = await syncSvc.syncPlatform(userId, 'leetcode');
    expect(res.success).toBe(false);

    const afterFail = await postgresAdapter.query<{ total_solved: number }>(
      `SELECT total_solved FROM stat_snapshots WHERE user_id = $1 AND platform = 'leetcode' ORDER BY recorded_at DESC LIMIT 1`,
      [userId]
    );
    expect(afterFail.rows[0]?.total_solved).toBe(42);
  });

  it('2. Rejects stale-job persistence after lease expiry and after replacement completion using independent connections', async () => {
    const userId = 'u_pg_stale_job';
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at)
       VALUES ($1, 'Stale Job User', 'stale@example.com', 'student', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [userId]
    );

    const svc = new SyncJobService();
    const jobId = `job_stale_${Date.now()}`;
    await postgresAdapter.query(
      `INSERT INTO sync_jobs (id, user_id, status, requested_at) VALUES ($1, $2, 'queued', NOW())`,
      [jobId, userId]
    );
    await postgresAdapter.query(
      `INSERT INTO sync_job_platforms (id, job_id, platform, status) VALUES ($1, $2, 'leetcode', 'queued')`,
      [`sjp_${jobId}_lc`, jobId]
    );

    // First worker claims the job
    const claim1 = await svc.claimJob(jobId, 30_000);
    expect(claim1).not.toBeNull();
    expect(claim1!.claimGeneration).toBe(1);

    // Simulate lease expiry via an independent PostgreSQL connection
    const externalPool = new Pool({ connectionString: dbUrl });
    try {
      await externalPool.query(
        `UPDATE sync_jobs SET lease_expires_at = NOW() - INTERVAL '10 seconds' WHERE id = $1`,
        [jobId]
      );
    } finally {
      await externalPool.end();
    }

    // Replacement worker reclaims the expired job
    const claim2 = await svc.claimJob(jobId, 30_000);
    expect(claim2).not.toBeNull();
    expect(claim2!.claimGeneration).toBe(2);
    expect(claim2!.claimToken).not.toBe(claim1!.claimToken);

    // Stale worker attempts to update platform status & complete job -> MUST be rejected
    const staleUpdate = await svc.updatePlatformStatus(jobId, 'leetcode', 'failed', 'STALE_ERROR', claim1!);
    expect(staleUpdate).toBe(false);
    const staleComplete = await svc.completeJob(jobId, 'failed', 'STALE_COMPLETE', claim1!);
    expect(staleComplete).toBe(false);

    // Replacement worker persists valid status and completes job
    const validUpdate = await svc.updatePlatformStatus(jobId, 'leetcode', 'completed', null, claim2!);
    expect(validUpdate).toBe(true);
    const validComplete = await svc.completeJob(jobId, 'completed', null, claim2!);
    expect(validComplete).toBe(true);

    // Stale worker attempts persistence AFTER replacement completion -> MUST still be rejected
    const postCompleteStale = await svc.completeJob(jobId, 'failed', 'POST_COMPLETE_STALE', claim1!);
    expect(postCompleteStale).toBe(false);

    const jobRow = await postgresAdapter.query<{ status: string; claim_generation: number }>(
      `SELECT status, claim_generation FROM sync_jobs WHERE id = $1`,
      [jobId]
    );
    expect(jobRow.rows[0]?.status).toBe('completed');
    expect(jobRow.rows[0]?.claim_generation).toBe(2);
  });

  it('3. Enforces institutional RBAC, cross-institution isolation, and Super Admin permissions on portal endpoints', async () => {
    const instA = 'inst_a_pg';
    const instB = 'inst_b_pg';
    const adminA = 'u_admin_a';
    const profA = 'u_prof_a';
    const studentA = 'u_student_a';
    const studentB = 'u_student_b';
    const superAdmin = 'u_super_admin';

    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, created_at, updated_at)
       VALUES ($1, 'Institute Alpha', 'ALPHA', NOW(), NOW()),
              ($2, 'Institute Beta', 'BETA', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [instA, instB]
    );

    const users = [
      [adminA, 'Admin A', 'admin_a@alpha.edu', 'admin'],
      [profA, 'Prof A', 'prof_a@alpha.edu', 'professor'],
      [studentA, 'Student A', 'student_a@alpha.edu', 'student'],
      [studentB, 'Student B', 'student_b@beta.edu', 'student'],
      [superAdmin, 'Super Admin', 'super@codepulse.dev', 'super_admin']
    ];
    for (const [id, name, email, role] of users) {
      await postgresAdapter.query(
        `INSERT INTO users (id, name, email, role, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
        [id, name, email, role]
      );
    }

    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
       VALUES ('im_1', $1, $2, 'admin', 'active', NOW(), NOW()),
              ('im_2', $1, $3, 'professor', 'active', NOW(), NOW()),
              ('im_3', $1, $4, 'student', 'active', NOW(), NOW()),
              ('im_4', $5, $6, 'student', 'active', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [instA, adminA, profA, studentA, instB, studentB]
    );

    const sign = (userId: string, email: string) =>
      jwt.sign({ userId, email }, jwtSecret, { expiresIn: '1h' });

    const studentAToken = sign(studentA, 'student_a@alpha.edu');
    const adminAToken = sign(adminA, 'admin_a@alpha.edu');
    const profAToken = sign(profA, 'prof_a@alpha.edu');
    const superToken = `sess_sa_pg_${Date.now()}`;
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "twoFactorEnabled", "createdAt", "updatedAt")
       VALUES ($1, 'Super Admin', 'super@codepulse.dev', TRUE, TRUE, NOW(), NOW()) ON CONFLICT (id) DO UPDATE SET "twoFactorEnabled" = TRUE`,
      [superAdmin]
    );
    await postgresAdapter.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
       VALUES ('sess_sa_pg_id', NOW() + INTERVAL '1 hour', $1, NOW(), NOW(), $2) ON CONFLICT (id) DO UPDATE SET token = $1`,
      [superToken, superAdmin]
    );
    await postgresAdapter.query(
      `INSERT INTO session_mfa_assurance (session_id, user_id, mfa_verified_at, reauthenticated_at, created_at, updated_at)
       VALUES ('sess_sa_pg_id', $1, NOW(), NOW(), NOW(), NOW()) ON CONFLICT (session_id) DO UPDATE SET mfa_verified_at = NOW(), reauthenticated_at = NOW()`,
      [superAdmin]
    );

    // Student cannot access professor/admin endpoints
    const stuAdminRes = await fetch(`${baseUrl}/api/professor/overview`, {
      headers: { Authorization: `Bearer ${studentAToken}` }
    });
    expect(stuAdminRes.status).toBe(403);

    // Admin A cannot access Institute B's data
    const crossInstRes = await fetch(`${baseUrl}/api/professor/students?institution_id=${instB}`, {
      headers: { Authorization: `Bearer ${adminAToken}` }
    });
    expect([403, 404]).toContain(crossInstRes.status);

    // Prof A can access professor overview for Institute A
    const profRes = await fetch(`${baseUrl}/api/professor/overview?institution_id=${instA}`, {
      headers: { Authorization: `Bearer ${profAToken}` }
    });
    expect(profRes.status).toBe(200);

    // Super Admin can access super-admin institutions
    const saRes = await fetch(`${baseUrl}/api/admin/institutions`, {
      headers: { Authorization: `Bearer ${superToken}` }
    });
    expect(saRes.status).toBe(200);
  });
});
