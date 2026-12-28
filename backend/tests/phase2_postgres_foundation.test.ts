import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import { getDb } from '../src/db/database.js';
import { ensureDomainUserProfile, auditIdentityConsistency } from '../src/services/identity.service.js';
import { syncJobService } from '../src/services/syncJob.service.js';

describe('Phase 2: PostgreSQL Foundation, Canonical Identity, Constraints & Two-Process Concurrency', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let dbUrl: string;
  let serverA: any;
  let serverB: any;
  let portA: number;
  let portB: number;
  let createApp: any;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p2-pg-'));
    const pgPort = 18500 + Math.floor(Math.random() * 400);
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
    process.env.ENABLE_AUTO_SYNC = 'false';
    process.env.FRONTEND_URL = 'https://codepulse-tracker.vercel.app';
    process.env.BETTER_AUTH_SECRET = 'phase2_pg_test_secret_at_least_32_characters_long';
    process.env.JWT_SECRET = 'phase2_pg_jwt_secret_at_least_32_characters_long';

    await postgresAdapter.disconnect();
    syncJobService.resetLifecycle();
    pool = postgresAdapter.connect(dbUrl);

    // Concurrent migration execution from two callers
    const [m1, m2] = await Promise.all([
      postgresAdapter.runMigrations(),
      postgresAdapter.runMigrations()
    ]);
    expect(m1.applied.length + m2.applied.length).toBe(POSTGRES_MIGRATIONS.length);

    ({ createApp } = await import('../src/app.js'));
    serverA = await new Promise((resolve) => {
      const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    });
    serverB = await new Promise((resolve) => {
      const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    });
    portA = serverA.address().port;
    portB = serverB.address().port;
  }, 60_000);

  afterAll(async () => {
    await syncJobService.drain(5000);
    if (serverA) serverA.close();
    if (serverB) serverB.close();
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('Stage 2.8: records migration checksums and runs repeated migrations idempotently', async () => {
    const again = await postgresAdapter.runMigrations();
    expect(again.applied).toEqual([]);

    const rows = await pool.query<{ version: string; checksum: string | null }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version ASC'
    );
    expect(rows.rowCount).toBe(POSTGRES_MIGRATIONS.length);
    for (const r of rows.rows) {
      expect(r.checksum).toBeTruthy();
    }
  });

  it('Stage 2.2 (F-005): provisions canonical identity idempotently, prevents duplicate profiles, and rejects ambiguous email merge', async () => {
    const uid = `usr_p2_canon_${Date.now()}`;
    const email = `canon_${Date.now()}@example.com`;

    await Promise.all([
      ensureDomainUserProfile({ userId: uid, name: 'Canon User', email }),
      ensureDomainUserProfile({ userId: uid, name: 'Canon User', email }),
      ensureDomainUserProfile({ userId: uid, name: 'Canon User', email })
    ]);

    const uRes = await pool.query('SELECT id, email, auth_user_id FROM users WHERE id = $1', [uid]);
    expect(uRes.rowCount).toBe(1);
    expect(uRes.rows[0].auth_user_id).toBe(uid);

    // Ambiguous email with a different userId must throw, never merge
    await expect(
      ensureDomainUserProfile({ userId: `${uid}_other`, name: 'Other', email })
    ).rejects.toThrow(/AMBIGUOUS_IDENTITY_CONFLICT/);

    // Better Auth sign-up automatically provisions domain users + user_settings via databaseHooks
    const baEmail = `ba_hook_${Date.now()}@example.com`;
    const signUpRes = await fetch(`http://127.0.0.1:${portA}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://codepulse-tracker.vercel.app' },
      body: JSON.stringify({ name: 'Hook User', email: baEmail, password: 'HookStrongPassword123!' })
    });
    expect(signUpRes.status).toBe(200);
    const signUpJson: any = await signUpRes.json();
    const baUserId = signUpJson.user?.id;
    expect(baUserId).toBeTruthy();

    const domainRow = await pool.query('SELECT id, email, auth_user_id FROM users WHERE id = $1', [baUserId]);
    expect(domainRow.rowCount).toBe(1);
    expect(domainRow.rows[0].email).toBe(baEmail);

    const audit = await auditIdentityConsistency();
    expect(audit.missingDomainProfiles).toEqual([]);
    expect(audit.orphanedPlatformAccounts).toBe(0);
    expect(audit.orphanedInstitutionMembers).toBe(0);
  });

  it('Stage 2.3 (F-006): disables SQLite fallback in production when DATABASE_URL is missing', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    const prevDbUrl = process.env.DATABASE_URL;
    try {
      process.env.NODE_ENV = 'production';
      process.env.VITEST = '';
      delete process.env.DATABASE_URL;

      expect(() => getDb()).toThrow(/SQLITE_DISABLED_IN_PRODUCTION/);
      expect(() => createApp()).toThrow(/POSTGRES_REQUIRED_IN_PRODUCTION/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.VITEST = prevVitest;
      process.env.DATABASE_URL = prevDbUrl;
    }
  });

  it('Stage 2.7: two backend servers share PostgreSQL state, sessions, idempotency, and sync deduplication', async () => {
    const baseA = `http://127.0.0.1:${portA}/api`;
    const baseB = `http://127.0.0.1:${portB}/api`;
    const email = `two_srv_${Date.now()}@example.com`;
    const password = 'TwoServerPassword123!';

    // Register on Server A
    const regRes = await fetch(`${baseA}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Two Server User', email, password })
    });
    expect(regRes.status).toBe(201);
    const regJson: any = await regRes.json();
    const token = regJson.data.token;

    // Server B validates the same session/token
    const meB = await fetch(`${baseB}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(meB.status).toBe(200);
    const meBJson: any = await meB.json();
    expect(meBJson.data.user.email).toBe(email);

    // Create goal with X-Idempotency-Key on Server A, replay on Server B -> no duplicate
    const idemKey = `goal-idem-${Date.now()}`;
    const goalBody = JSON.stringify({
      title: 'Two Server Goal',
      goal_type: 'problems_solved',
      target: 10,
      start_date: '2026-01-01',
      end_date: '2026-12-31'
    });
    const gA = await fetch(`${baseA}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Idempotency-Key': idemKey },
      body: goalBody
    });
    expect(gA.status).toBe(200);

    const gB = await fetch(`${baseB}/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Idempotency-Key': idemKey },
      body: goalBody
    });
    expect(gB.status).toBe(200);
    expect(gB.headers.get('x-idempotency-replayed')).toBe('true');

    const goalsListA = await fetch(`${baseA}/goals`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json());
    expect(goalsListA.data.length).toBe(1);

    // Seed verified platform account before concurrent sync across Server A and Server B
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       SELECT 'pa_p2_shared_lc', id, 'leetcode', 'p2_shared_lc', 'https://leetcode.com/u/p2_shared_lc/', 'connected', 1, NOW(), NOW(), NOW()
       FROM users ORDER BY created_at DESC LIMIT 1
       ON CONFLICT (user_id, platform) DO UPDATE SET connection_status = 'connected', is_verified = 1`
    );

    // Concurrent sync requests across Server A and Server B -> single active job
    const [syncA, syncB] = await Promise.all([
      fetch(`${baseA}/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch(`${baseB}/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).then(r => r.json())
    ]);
    const jobIdA = syncA.jobId || syncA.data?.jobId;
    const jobIdB = syncB.jobId || syncB.data?.jobId;
    expect(jobIdA).toBeTruthy();
    expect(jobIdA).toBe(jobIdB);
  });
});
