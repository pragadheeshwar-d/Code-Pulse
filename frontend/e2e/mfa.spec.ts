import { test, expect, Page } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { Pool } = require(path.resolve(import.meta.dirname, '../../backend/node_modules/pg/lib/index.js'));

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:5055';
const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5175';
const DB_URL = process.env.E2E_DATABASE_URL!;
const SCREENSHOT_DIR = path.resolve(import.meta.dirname, '../../implementation-reports/codepulse-v2/phase-07-2/evidence/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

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

function generateTotpFromSecret(secret: string): string {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / 30);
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

let pool: any;

test.beforeAll(async () => {
  pool = new Pool({ connectionString: DB_URL });
});

test.afterAll(async () => {
  if (pool) await pool.end();
});

async function signUpAndVerify(email: string, password: string, name: string, role: 'student' | 'professor' | 'super_admin') {
  const res = await fetch(`${API_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
    body: JSON.stringify({ email, password, name })
  });
  if (!res.ok) throw new Error(`Signup failed: ${res.status}`);
  const body: any = await res.json();
  await pool.query(`UPDATE "user" SET "emailVerified" = TRUE WHERE id = $1`, [body.user.id]);
  await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, body.user.id]);
  return { userId: body.user.id, email, password };
}

async function logoutBrowser(page: Page) {
  await page.evaluate(async () => {
    await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => {});
    localStorage.clear();
  });
}

test.describe('Phase 7.2 — Super Admin MFA Browser Journeys (A–G)', () => {
  test('Journeys A-F: Enrollment, Returning TOTP Login, Direct Bypass Block, Recovery Codes, Step-Up Reauth & Session Revocation', async ({ page }) => {
    const pwd = 'SuperAdminPassword12345!';
    const sa = await signUpAndVerify(`mfa_e2e_sa_${Date.now()}@example.com`, pwd, 'SA MFA E2E', 'super_admin');
    const targetStu = await signUpAndVerify(`mfa_e2e_stu_${Date.now()}@example.com`, pwd, 'Target Student', 'student');

    // Journey C (incomplete MFA): login -> restricted enrollment screen -> direct API blocked
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(sa.email);
    await page.locator('input[type="password"]').fill(pwd);
    await page.locator('button[type="submit"]').click({ force: true });

    await expect(page.locator('text=Super Admin MFA Required')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mfa-enrollment-password.png'), fullPage: true });

    const directBlocked = await page.evaluate(async () => {
      const r = await fetch('/api/admin/dashboard/summary');
      return { status: r.status, body: await r.json() };
    });
    expect(directBlocked.status).toBe(403);
    expect(directBlocked.body.code).toBe('MFA_ENROLLMENT_REQUIRED');

    // Journey A: Start enrollment -> QR & manual secret -> verify TOTP -> save backup codes -> Dashboard
    await page.locator('#mfa-enroll-password').fill(pwd);
    await page.locator('button:has-text("Continue to Authenticator Setup")').click();

    await expect(page.locator('img[alt="Authenticator QR Code"]')).toBeVisible();
    const secret = (await page.locator('[data-testid="mfa-manual-secret"]').innerText()).trim();
    expect(secret.length).toBeGreaterThan(8);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mfa-enrollment-qr.png'), fullPage: true });

    const totpCode = generateTotpFromSecret(secret);
    await page.locator('#mfa-enroll-code').fill(totpCode);
    await page.locator('button:has-text("Verify & Activate MFA")').click();

    await expect(page.locator('[data-testid="mfa-backup-codes"]')).toBeVisible();
    const backupText = await page.locator('[data-testid="mfa-backup-codes"]').innerText();
    const backupCodes = backupText.split(/\s+/).map((s) => s.trim()).filter(Boolean);
    expect(backupCodes.length).toBeGreaterThanOrEqual(8);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mfa-backup-codes.png'), fullPage: true });

    await page.locator('button:has-text("I Have Saved My Recovery Codes")').click();
    await page.goto('/admin/dashboard', { waitUntil: 'networkidle' });
    await expect(page.locator('text=Super Admin').first()).toBeVisible();

    // Journey B: Logout -> Returning Super Admin login -> invalid TOTP rejected -> valid TOTP accepted
    await logoutBrowser(page);
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(sa.email);
    await page.locator('input[type="password"]').fill(pwd);
    await page.locator('button[type="submit"]').click({ force: true });

    await expect(page.locator('text=Two-Factor Verification')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mfa-login-challenge.png'), fullPage: true });

    await page.locator('#signin-mfa-code').fill('000000');
    await page.locator('button:has-text("Verify & Sign In")').click({ force: true });
    await expect(page.locator('[role="alert"]')).toBeVisible();

    await page.locator('#signin-mfa-code').fill(generateTotpFromSecret(secret));
    await page.locator('button:has-text("Verify & Sign In")').click({ force: true });
    await page.waitForSelector('aside', { timeout: 15_000 });

    // Journey D: Logout -> Login with single-use backup code -> reuse rejected
    await logoutBrowser(page);
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(sa.email);
    await page.locator('input[type="password"]').fill(pwd);
    await page.locator('button[type="submit"]').click({ force: true });

    await page.locator('button:has-text("Use a recovery backup code instead")').click();
    await page.locator('#signin-mfa-code').fill(backupCodes[0]);
    await page.locator('button:has-text("Verify & Sign In")').click({ force: true });
    await page.waitForSelector('aside', { timeout: 15_000 });

    // Reuse of consumed backup code fails
    await logoutBrowser(page);
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(sa.email);
    await page.locator('input[type="password"]').fill(pwd);
    await page.locator('button[type="submit"]').click({ force: true });
    await page.locator('button:has-text("Use a recovery backup code instead")').click();
    await page.locator('#signin-mfa-code').fill(backupCodes[0]);
    await page.locator('button:has-text("Verify & Sign In")').click({ force: true });
    await expect(page.locator('[role="alert"]')).toBeVisible();

    // Sign back in with TOTP for Journey E & F
    await page.locator('button:has-text("Use authenticator TOTP code instead")').click();
    await page.locator('#signin-mfa-code').fill(generateTotpFromSecret(secret));
    await page.locator('button:has-text("Verify & Sign In")').click({ force: true });
    await page.waitForSelector('aside', { timeout: 15_000 });

    // Journey E: Expire reauth -> Verify TOTP Now banner -> step-up reauth -> sensitive mutation succeeds
    await pool.query(
      `UPDATE session_mfa_assurance SET reauthenticated_at = NOW() - INTERVAL '2 hours' WHERE user_id = $1`,
      [sa.userId]
    );
    await page.goto('/admin/dashboard', { waitUntil: 'networkidle' });
    await expect(page.locator('button:has-text("Verify TOTP Now")')).toBeVisible();
    await page.locator('button:has-text("Verify TOTP Now")').click();
    await page.locator('form input[placeholder="000000"]').fill(generateTotpFromSecret(secret));
    await page.locator('button:has-text("Confirm")').click();
    await expect(page.locator('button:has-text("Verify TOTP Now")')).toHaveCount(0);

    const suspendRes = await page.evaluate(async (uid) => {
      const r = await fetch(`/api/admin/users/${uid}/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'E2E Journey E reauth verified' })
      });
      return r.status;
    }, targetStu.userId);
    expect(suspendRes).toBe(200);

    // Journey F: Session revocation -> privileged API immediately denied
    await pool.query(`DELETE FROM "session" WHERE "userId" = $1`, [sa.userId]);
    const revokedRes = await page.evaluate(async () => {
      const r = await fetch('/api/admin/dashboard/summary');
      return r.status;
    });
    expect(revokedRes).toBe(401);
  });
});
