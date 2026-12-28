import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import jwt from 'jsonwebtoken';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotpFromUri(totpUri: string, offsetSteps = 0): string {
  const parsed = new URL(totpUri);
  const secret = parsed.searchParams.get('secret') || '';
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + offsetSteps;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function extractCookies(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((c) => c.split(';')[0])
    .filter(Boolean)
    .join('; ');
}

function getSetCookies(res: globalThis.Response): string[] {
  const anyHeaders = res.headers as any;
  if (typeof anyHeaders.getSetCookie === 'function') {
    return anyHeaders.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

describe('Phase 7.2 — Super Admin Mandatory MFA, Recovery, Reauthentication & Two-Process Verification', () => {
  let pgDir: string;
  let pgServer: EmbeddedPostgres;
  let server: http.Server;
  let baseUrl: string;
  let databaseUrl: string;
  const port = 16600 + Math.floor(Math.random() * 400);
  const origEnv = { ...process.env };

  const adminEmail = 'sa_mfa_72@example.com';
  const adminPassword = 'SuperSecurePassword12345!';
  const secondAdminEmail = 'sa_mfa_second_72@example.com';
  const studentEmail = 'stu_mfa_72@example.com';

  let adminId = '';
  let secondAdminId = '';
  let studentId = '';
  let totpUri = '';
  let backupCodes: string[] = [];
  let adminCookie = '';

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p72-mfa-'));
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
    process.env.BETTER_AUTH_SECRET = 'phase72_mfa_test_secret_min_32_chars_ok';
    process.env.JWT_SECRET = 'phase72_jwt_test_secret_min_32_chars_ok';
    delete process.env.DATABASE_PATH;

    postgresAdapter.connect(databaseUrl);
    await postgresAdapter.runMigrations();
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    process.env.BACKEND_URL = baseUrl;
    process.env.BETTER_AUTH_URL = baseUrl;

    // Sign up Super Admin, Second Super Admin, and Student via Better Auth
    for (const [email, name, role] of [
      [adminEmail, 'Super Admin 72', 'super_admin'],
      [secondAdminEmail, 'Super Admin Two 72', 'super_admin'],
      [studentEmail, 'Student 72', 'student']
    ] as const) {
      const signUp = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email, password: adminPassword, name })
      });
      expect(signUp.status).toBe(200);
      const body: any = await signUp.json();
      await postgresAdapter.query(`UPDATE "user" SET "emailVerified" = TRUE WHERE id = $1`, [body.user.id]);
      await postgresAdapter.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, body.user.id]);
      if (email === adminEmail) adminId = body.user.id;
      if (email === secondAdminEmail) secondAdminId = body.user.id;
      if (email === studentEmail) studentId = body.user.id;
    }
  }, 120_000);

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pgServer) {
      await Promise.race([pgServer.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    try { fs.rmSync(pgDir, { recursive: true, force: true }); } catch {}
  }, 60_000);

  it('1. Blocks un-enrolled Super Admin from privileged APIs and enforces verified TOTP enrollment', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword })
    });
    expect(loginRes.status).toBe(200);
    adminCookie = extractCookies(getSetCookies(loginRes));
    expect(adminCookie).toContain('better-auth.session_token');

    // Legacy JWT cannot bypass Super Admin MFA
    const legacyJwt = jwt.sign({ userId: adminId, email: adminEmail }, process.env.JWT_SECRET!, { expiresIn: '1h' });
    const legacyBlocked = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Authorization: `Bearer ${legacyJwt}` }
    });
    expect(legacyBlocked.status).toBe(403);
    expect(((await legacyBlocked.json()) as any).code).toBe('MFA_ENROLLMENT_REQUIRED');

    // Un-enrolled Super Admin session blocked from privileged API
    const blocked = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: adminCookie }
    });
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as any).code).toBe('MFA_ENROLLMENT_REQUIRED');

    // Start enrollment
    const startRes = await fetch(`${baseUrl}/api/admin/mfa/enroll/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ password: adminPassword })
    });
    expect(startRes.status).toBe(200);
    const startBody: any = await startRes.json();
    totpUri = startBody.data.totpURI;
    backupCodes = startBody.data.backupCodes;
    expect(totpUri).toContain('otpauth://totp/');
    expect(backupCodes.length).toBeGreaterThanOrEqual(8);

    // Invalid code does NOT activate MFA
    const badVerify = await fetch(`${baseUrl}/api/admin/mfa/enroll/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: '000000' })
    });
    expect([400, 401]).toContain(badVerify.status);
    const stillBlocked = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: adminCookie }
    });
    expect(stillBlocked.status).toBe(403);

    // Valid TOTP activates MFA and verifies current session
    const validCode = generateTotpFromUri(totpUri);
    const goodVerify = await fetch(`${baseUrl}/api/admin/mfa/enroll/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: validCode })
    });
    expect(goodVerify.status).toBe(200);
    const rotated = extractCookies(getSetCookies(goodVerify));
    if (rotated) adminCookie = rotated;

    const allowed = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: adminCookie }
    });
    expect(allowed.status).toBe(200);
  });

  it('2. Enforces TOTP challenge on login, rejects invalid/legacy/pre-enforcement sessions, and verifies single-use backup codes', async () => {
    // Legacy JWT is now rejected with MFA_VERIFICATION_REQUIRED
    const legacyJwt = jwt.sign({ userId: adminId, email: adminEmail }, process.env.JWT_SECRET!, { expiresIn: '1h' });
    const legacyBlocked = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Authorization: `Bearer ${legacyJwt}` }
    });
    expect(legacyBlocked.status).toBe(403);
    expect(((await legacyBlocked.json()) as any).code).toBe('MFA_VERIFICATION_REQUIRED');

    // Returning Super Admin login triggers twoFactorRedirect
    const login2 = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword })
    });
    expect(login2.status).toBe(200);
    const login2Body: any = await login2.json();
    expect(login2Body.twoFactorRedirect).toBe(true);
    const twoFactorCookie = extractCookies(getSetCookies(login2));

    // Invalid TOTP rejected
    const badTotp = await fetch(`${baseUrl}/api/auth/two-factor/verify-totp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: twoFactorCookie },
      body: JSON.stringify({ code: '999999', trustDevice: false })
    });
    expect(badTotp.ok).toBe(false);

    // Single-use backup code succeeds once, then reuse fails
    const firstBackup = backupCodes[0];
    const okBackup = await fetch(`${baseUrl}/api/auth/two-factor/verify-backup-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: twoFactorCookie },
      body: JSON.stringify({ code: firstBackup, trustDevice: false })
    });
    expect(okBackup.status).toBe(200);
    const verifiedCookie = extractCookies(getSetCookies(okBackup));
    expect(verifiedCookie).toContain('better-auth.session_token');

    // Verified session can access privileged API
    const dashOk = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: verifiedCookie }
    });
    expect(dashOk.status).toBe(200);
    adminCookie = verifiedCookie;

    // Reusing consumed backup code is rejected on new login challenge
    const login3 = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword })
    });
    const tfCookie3 = extractCookies(getSetCookies(login3));
    const reuseBackup = await fetch(`${baseUrl}/api/auth/two-factor/verify-backup-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Cookie: tfCookie3 },
      body: JSON.stringify({ code: firstBackup, trustDevice: false })
    });
    expect(reuseBackup.ok).toBe(false);
  });

  it('3. Enforces sensitive-action reauthentication and recovery-code regeneration', async () => {
    // Expire reauthenticated_at in DB
    await postgresAdapter.query(
      `UPDATE session_mfa_assurance SET reauthenticated_at = NOW() - INTERVAL '2 hours' WHERE user_id = $1`,
      [adminId]
    );

    const staleReauthRes = await fetch(`${baseUrl}/api/admin/users/${studentId}/suspend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Reauth enforcement check' })
    });
    expect(staleReauthRes.status).toBe(403);
    expect(((await staleReauthRes.json()) as any).code).toBe('REAUTHENTICATION_REQUIRED');

    // Step-up reauth with valid TOTP
    const code = generateTotpFromUri(totpUri);
    const reauthRes = await fetch(`${baseUrl}/api/admin/mfa/reauth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code })
    });
    expect(reauthRes.status).toBe(200);

    // Now sensitive mutation succeeds
    const suspendOk = await fetch(`${baseUrl}/api/admin/users/${studentId}/suspend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Reauth verified suspension' })
    });
    expect(suspendOk.status).toBe(200);

    // Regenerate backup codes
    const regenRes = await fetch(`${baseUrl}/api/admin/mfa/backup-codes/regenerate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ password: adminPassword })
    });
    expect(regenRes.status).toBe(200);
    const regenBody: any = await regenRes.json();
    expect(regenBody.data.backupCodes.length).toBeGreaterThanOrEqual(8);
  });

  it('4. Enforces MFA, incomplete-session denial, and session revocation across two independent OS processes', async () => {
    const distServer = path.resolve(process.cwd(), 'dist/server.js');
    const portA = 5161;
    const portB = 5162;

    const spawnServer = async (srvPort: number) => {
      const child = spawn('node', [distServer], {
        env: {
          ...process.env,
          NODE_ENV: 'development',
          VITEST: 'true',
          PORT: String(srvPort),
          HOST: '127.0.0.1',
          DB_DIALECT: 'postgres',
          DATABASE_URL: databaseUrl,
          BETTER_AUTH_URL: `http://127.0.0.1:${srvPort}`,
          BACKEND_URL: `http://127.0.0.1:${srvPort}`,
          BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
          JWT_SECRET: process.env.JWT_SECRET!,
          ENABLE_AUTO_SYNC: 'false'
        },
        stdio: ['ignore', 'pipe', 'pipe']
      });
      for (let i = 0; i < 120; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${srvPort}/health/ready`);
          if (r.status === 200) return child;
        } catch {}
        await new Promise((r) => setTimeout(r, 250));
      }
      child.kill('SIGKILL');
      throw new Error(`Child server on port ${srvPort} failed to become ready`);
    };

    const procA = await spawnServer(portA);
    const procB = await spawnServer(portB);
    try {
      expect(procA.pid).toBeTruthy();
      expect(procB.pid).toBeTruthy();
      expect(procA.pid).not.toBe(procB.pid);

      // Verified session from Server A works on Server B
      const resB = await fetch(`http://127.0.0.1:${portB}/api/admin/dashboard/summary`, {
        headers: { Cookie: adminCookie }
      });
      expect(resB.status).toBe(200);

      // Un-enrolled secondAdmin cannot access either Server A or Server B
      const loginSecond = await fetch(`http://127.0.0.1:${portA}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email: secondAdminEmail, password: adminPassword })
      });
      const secondCookie = extractCookies(getSetCookies(loginSecond));
      const blockedB = await fetch(`http://127.0.0.1:${portB}/api/admin/dashboard/summary`, {
        headers: { Cookie: secondCookie }
      });
      expect(blockedB.status).toBe(403);
      expect(((await blockedB.json()) as any).code).toBe('MFA_ENROLLMENT_REQUIRED');

      // Revoking session in DB (or via Server A) denies access on Server B
      await postgresAdapter.query(`DELETE FROM "session" WHERE "userId" = $1`, [adminId]);
      const revokedB = await fetch(`http://127.0.0.1:${portB}/api/admin/dashboard/summary`, {
        headers: { Cookie: adminCookie }
      });
      expect(revokedB.status).toBe(401);
    } finally {
      procA.kill('SIGTERM');
      procB.kill('SIGTERM');
    }
  }, 120_000);
});
