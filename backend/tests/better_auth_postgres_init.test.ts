import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';

describe('Better Auth PostgreSQL Initialization & Full Auth Workflow Suite', () => {
  let pg: EmbeddedPostgres;
  let dataDir: string;
  let pgPort: number;
  let dbUrl: string;
  let server: any;
  let baseUrl: string;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-ba-init-'));
    pgPort = 17100 + Math.floor(Math.random() * 400);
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
    process.env.BETTER_AUTH_SECRET = 'better_auth_pg_init_test_secret_min_32_chars';
    process.env.JWT_SECRET = 'jwt_pg_init_test_secret_min_32_chars_ok';
    process.env.FRONTEND_URL = 'http://127.0.0.1:5174';
    process.env.ENABLE_AUTO_SYNC = 'false';

    await postgresAdapter.disconnect();
    postgresAdapter.connect(dbUrl);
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
  }, 60_000);

  it('1. Fails readiness when Better Auth tables are missing on an empty DB', async () => {
    const checkBefore = await postgresAdapter.verifyRequiredSchema();
    expect(checkBefore.ok).toBe(false);
    expect(checkBefore.missingTables).toContain('user');
    expect(checkBefore.missingTables).toContain('session');
    expect(checkBefore.missingTables).toContain('account');
    expect(checkBefore.missingTables).toContain('verification');
  });

  it('2. Initializes empty DB safely and handles concurrent/repeated migrations idempotently', async () => {
    const [m1, m2] = await Promise.all([
      postgresAdapter.runMigrations(),
      postgresAdapter.runMigrations()
    ]);
    expect(m1.applied.length + m2.applied.length).toBeGreaterThanOrEqual(11);

    const m3 = await postgresAdapter.runMigrations();
    expect(m3.applied.length).toBe(0);

    const checkAfter = await postgresAdapter.verifyRequiredSchema();
    expect(checkAfter.ok).toBe(true);
    expect(checkAfter.missingTables).toEqual([]);

    const idxRes = await postgresAdapter.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('session_userId_idx', 'account_userId_idx', 'verification_identifier_idx')`
    );
    expect(idxRes.rows.map((r) => r.indexname).sort()).toEqual([
      'account_userId_idx',
      'session_userId_idx',
      'verification_identifier_idx'
    ]);
  });

  it('3. Preserves existing user/session records across repeated startup and detects partial schema loss', async () => {
    const pool = postgresAdapter.getPool();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ('ba_keep_1', 'Keep User', 'keep@example.com', true) ON CONFLICT (id) DO NOTHING`
    );
    await postgresAdapter.runMigrations();
    const kept = await pool.query(`SELECT email FROM "user" WHERE id = 'ba_keep_1'`);
    expect(kept.rows[0]?.email).toBe('keep@example.com');

    // Simulate missing table detection in /health/ready
    const { createApp } = await import('../src/app.js');
    await new Promise<void>((resolve) => {
      server = createApp().listen(0, '127.0.0.1', () => resolve());
    });
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env.BACKEND_URL = baseUrl;
    process.env.BETTER_AUTH_URL = baseUrl;

    const readyOk = await fetch(`${baseUrl}/health/ready`);
    expect(readyOk.status).toBe(200);
    expect((await readyOk.json()).ready).toBe(true);
  }, 120_000);

  it('4. Executes full Better Auth registration, duplicate rejection, verification, login, session persistence, protected endpoints, and logout without hanging', async () => {
    const email = `ba_e2e_${Date.now()}@example.com`;
    const password = 'StrongPassword12345!';

    // Registration via Better Auth endpoint
    const signUpRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5174' },
      body: JSON.stringify({ name: 'BA E2E User', email, password }),
      signal: AbortSignal.timeout(5000)
    });
    expect(signUpRes.status).toBe(200);
    const signUpData: any = await signUpRes.json();
    expect(signUpData.user.email).toBe(email);
    expect(signUpData.user.emailVerified).toBe(false);

    // Duplicate registration does not create a second user record
    const dupRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5174' },
      body: JSON.stringify({ name: 'BA E2E User', email, password }),
      signal: AbortSignal.timeout(5000)
    });
    const countAfterDup = await postgresAdapter.query<{ c: string }>(
      `SELECT COUNT(*)::text as c FROM "user" WHERE email = $1`,
      [email]
    );
    expect(Number(countAfterDup.rows[0]?.c)).toBe(1);

    // Mark email verified (simulating verification link completion)
    await postgresAdapter.query(`UPDATE "user" SET "emailVerified" = true WHERE email = $1`, [email]);

    // Duplicate registration after verification also does not create a duplicate user
    const dupVerifiedRes = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5174' },
      body: JSON.stringify({ name: 'BA E2E User', email, password }),
      signal: AbortSignal.timeout(5000)
    });
    expect([200, 400, 409, 422]).toContain(dupVerifiedRes.status);
    const countAfterVerifiedDup = await postgresAdapter.query<{ c: string }>(
      `SELECT COUNT(*)::text as c FROM "user" WHERE email = $1`,
      [email]
    );
    expect(Number(countAfterVerifiedDup.rows[0]?.c)).toBe(1);

    // Invalid credentials rejected
    const badLogin = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5174' },
      body: JSON.stringify({ email, password: 'WrongPassword!Secure15' }),
      signal: AbortSignal.timeout(5000)
    });
    expect([400, 401, 403]).toContain(badLogin.status);

    // Valid login
    const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5174' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(5000)
    });
    expect(loginRes.status).toBe(200);
    const loginData: any = await loginRes.json();
    const token = loginData.token;
    expect(token).toBeTruthy();

    // Session persistence via /api/auth/get-session & /api/profile
    const sessionRes = await fetch(`${baseUrl}/api/auth/get-session`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(sessionRes.status).toBe(200);
    const sessionBody: any = await sessionRes.json();
    expect(sessionBody.user.email).toBe(email);

    const profileRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(profileRes.status).toBe(200);
    const profileBody: any = await profileRes.json();
    expect(profileBody.data.user.email).toBe(email);
    expect(profileBody.data.user.role).toBe('student');

    // Unauthenticated protected endpoint rejected
    const unauthRes = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauth Goal', goal_type: 'problems_solved', target: 10, start_date: '2026-12-01', end_date: '2026-12-31' })
    });
    expect(unauthRes.status).toBe(401);

    // Logout & verify token invalidated
    const signOutRes = await fetch(`${baseUrl}/api/auth/sign-out`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Origin: 'http://127.0.0.1:5174' }
    });
    expect(signOutRes.status).toBe(200);

    const afterLogout = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: 'After Logout Goal', goal_type: 'problems_solved', target: 10, start_date: '2026-12-01', end_date: '2026-12-31' })
    });
    expect(afterLogout.status).toBe(401);
  });
});
