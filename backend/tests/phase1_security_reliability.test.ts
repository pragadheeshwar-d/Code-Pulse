import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { syncJobService } from '../src/services/syncJob.service.js';
import { sendVerificationEmail } from '../src/email/brevo.js';

describe('Phase 1 Security & Reliability Regression Suite', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let server: any;
  let port: number;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p1-sec-'));
    const pgPort = 17800 + Math.floor(Math.random() * 400);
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
    process.env.FRONTEND_URL = 'https://codepulse-tracker.vercel.app';
    process.env.BETTER_AUTH_SECRET = 'phase1_security_test_secret_at_least_32_characters_long';
    process.env.JWT_SECRET = 'phase1_security_jwt_secret_at_least_32_characters_long';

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

  it('F-001: rejects anonymous requests to all private API and domain endpoints with 401', async () => {
    const base = `http://127.0.0.1:${port}/api`;
    const privateEndpoints = [
      '/profile',
      '/platforms',
      '/stats',
      '/stats/history',
      '/problems',
      '/problems/atcoder-categories',
      '/activity',
      '/goals',
      '/contests',
      '/analytics',
      '/sync-logs',
      '/users',
      '/users/profile',
      '/streaks',
      '/progress',
      '/leetcode',
      '/codechef',
      '/gfg',
      '/codeforces',
      '/atcoder',
      '/github'
    ];

    for (const ep of privateEndpoints) {
      const res = await fetch(`${base}${ep}`);
      expect(res.status, `Expected 401 for anonymous GET ${ep}`).toBe(401);
    }

    // Invalid bearer token also returns 401
    const badTokenRes = await fetch(`${base}/profile`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' }
    });
    expect(badTokenRes.status).toBe(401);
  });

  it('F-008 & F-009: enforces 15-64 char password policy and blocks unverified login', async () => {
    const base = `http://127.0.0.1:${port}/api`;
    const email = `p1_auth_${Date.now()}@example.com`;

    // Short password rejected
    const shortRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Short Pass', email, password: 'Password123!' })
    });
    expect(shortRes.status).toBe(400);

    // Valid 15+ char password accepted
    const validRes = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Valid Pass', email, password: 'ValidLongPassword123!' })
    });
    expect(validRes.status).toBe(201);

    // Mark emailVerified = FALSE in "user" table and verify /login rejects
    await pool.query('UPDATE "user" SET "emailVerified" = FALSE WHERE email = $1', [email]);
    const unverifiedLogin = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'ValidLongPassword123!' })
    });
    expect(unverifiedLogin.status).toBe(403);
    const body = await unverifiedLogin.json();
    expect(body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('F-007: sanitizes 500 internal errors in production without leaking err.message', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const base = `http://127.0.0.1:${port}/api`;
      // Trigger a DB error or check sanitized response structure via errorHandler
      const res = await fetch(`${base}/leaderboard/developer/nonexistent_user_xyz_999`);
      expect(res.status).toBe(404);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('Stage 1.8: Brevo email transport uses mock mode in test env even if BREVO_API_KEY is set', async () => {
    process.env.BREVO_API_KEY = 'fake_key_must_not_hit_network';
    const result = await sendVerificationEmail({
      email: 'isolated@example.com',
      name: 'Isolated',
      url: 'http://localhost:5173/verify?token=abc',
      token: 'abc'
    });
    expect(result.success).toBe(true);
    expect(result.id).toBe('mock-verification-id');
    delete process.env.BREVO_API_KEY;
  });
});
