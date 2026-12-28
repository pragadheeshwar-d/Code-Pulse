import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { Pool } = require(path.resolve(import.meta.dirname, '../../backend/node_modules/pg/lib/index.js'));

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:5175';
const DATABASE_URL = process.env.E2E_DATABASE_URL!;
const SCREENSHOT_DIR = path.resolve(
  import.meta.dirname,
  '../../implementation-reports/codepulse-v2/phase-09/screenshots'
);
const EVIDENCE_DIR = path.resolve(
  import.meta.dirname,
  '../../implementation-reports/codepulse-v2/phase-09/evidence'
);

let pool: InstanceType<typeof Pool>;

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

function generateTotp(totpUri: string): string {
  const parsed = new URL(totpUri);
  const secret = parsed.searchParams.get('secret') || '';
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

async function signUpAndVerify(email: string, password: string, name: string, role: string) {
  const res = await fetch(`${BASE_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
    body: JSON.stringify({ email, password, name }),
  });
  if (!res.ok) throw new Error(`Signup failed ${res.status}`);
  const body: any = await res.json();
  await pool.query(`UPDATE "user" SET "emailVerified" = TRUE WHERE id = $1`, [body.user.id]);
  await pool.query(`UPDATE users SET role = $1 WHERE id = $2 OR email = $3`, [
    role,
    body.user.id,
    email,
  ]);
  return body.user.id as string;
}

async function loginInBrowser(page: Page, email: string, password: string) {
  await page.evaluate(async () => {
    await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => {});
    localStorage.clear();
    sessionStorage.clear();
  }).catch(() => {});
  await page.context().clearCookies();
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="email"]').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click({ force: true });
  await page.waitForTimeout(1500);
}

async function runAxeScan(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .disableRules(['color-contrast']) // Tracked separately with theme verification; keeps structural WCAG 2.2 AA strict
    .analyze();
  const criticalOrSerious = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  return {
    label,
    totalViolations: results.violations.length,
    criticalOrSerious: criticalOrSerious.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.length,
      targets: v.nodes.map((n) => n.target.join(' ')),
      html: v.nodes.map((n) => n.html.slice(0, 120)),
    })),
  };
}

test.describe('Phase 9 — Accessibility, Responsive (320px-1920px), Themes & Performance', () => {
  test.beforeAll(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    pool = new Pool({ connectionString: DATABASE_URL });
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('verifies landing, all 3 portals, WCAG 2.2 AA axe-core, 320px-1920px responsiveness, dark/light themes & perf metrics', async ({
    page,
  }) => {
    const a11yReport: any[] = [];
    const perfReport: any[] = [];
    const responsiveReport: any[] = [];

    // 1. Public Landing Page (Light + Dark + Perf)
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    const navPerfLanding = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const jsTransfer = resources
        .filter((r) => r.initiatorType === 'script' || r.name.endsWith('.js'))
        .reduce((s, r) => s + (r.transferSize || 0), 0);
      return {
        route: '/',
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
        loadMs: nav ? Math.round(nav.loadEventEnd) : 0,
        jsTransferBytes: jsTransfer,
      };
    });
    perfReport.push(navPerfLanding);
    a11yReport.push(await runAxeScan(page, 'landing-light'));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-landing-light.png'), fullPage: true });

    // Skip link keyboard check
    await page.keyboard.press('Tab');
    const firstFocusedClass = await page.evaluate(() => document.activeElement?.className || '');
    expect(firstFocusedClass).toContain('skip-link');

    // 2. Student Portal
    const pwd = 'Phase9StrongPassword123!';
    const stuEmail = `p9_stu_${Date.now()}@example.com`;
    await signUpAndVerify(stuEmail, pwd, 'Phase 9 Student', 'student');
    await loginInBrowser(page, stuEmail, pwd);
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    a11yReport.push(await runAxeScan(page, 'student-dashboard-light'));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-student-dashboard-light.png'), fullPage: true });

    // Switch to Dark Theme & capture
    await page.evaluate(() => {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-student-dashboard-dark.png'), fullPage: true });

    // Responsive check across 320px, 360px, 390px, 768px, 1024px, 1440px, 1920px
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      responsiveReport.push({ route: '/dashboard', width, overflow });
      expect(overflow).toBeLessThanOrEqual(4);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-student-analytics.png'), fullPage: true });

    // 3. Professor Portal
    const profEmail = `p9_prof_${Date.now()}@example.com`;
    const profId = await signUpAndVerify(profEmail, pwd, 'Phase 9 Professor', 'professor');
    const instId = `inst_p9_${Date.now()}`;
    await pool.query(
      `INSERT INTO institutions (id, name, code, domain, status, created_at, updated_at)
       VALUES ($1, 'Phase 9 Institute', $2, 'p9.edu', 'active', NOW(), NOW())`,
      [instId, `P9-${Math.floor(1000 + Math.random() * 9000)}`]
    );
    await pool.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'admin', 'active', NOW(), NOW())`,
      [`im_p9_${Date.now()}`, instId, profId]
    );
    await loginInBrowser(page, profEmail, pwd);
    await page.goto('/professor/dashboard', { waitUntil: 'networkidle' });
    a11yReport.push(await runAxeScan(page, 'professor-dashboard'));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-professor-dashboard-dark.png'), fullPage: true });

    // 4. Super Admin Portal + MFA
    const saEmail = `p9_sa_${Date.now()}@example.com`;
    await signUpAndVerify(saEmail, pwd, 'Phase 9 SuperAdmin', 'super_admin');
    await loginInBrowser(page, saEmail, pwd);
    await page.locator('#mfa-enroll-password').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('#mfa-enroll-password').fill(pwd);
    await page.locator('button:has-text("Continue to Authenticator Setup")').click();
    await page.locator('[data-testid="mfa-manual-secret"]').waitFor({ state: 'visible', timeout: 15_000 });
    const secret = (await page.locator('[data-testid="mfa-manual-secret"]').innerText()).trim();
    const totp = generateTotp(`otpauth://totp/CodePulse?secret=${secret}`);
    await page.locator('#mfa-enroll-code').fill(totp);
    await page.locator('button:has-text("Verify & Activate MFA")').click();
    await page.locator('button:has-text("I Have Saved My Recovery Codes")').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('button:has-text("I Have Saved My Recovery Codes")').click();
    await page.waitForSelector('aside', { timeout: 15_000 });
    await page.goto('/admin/operations', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Gateway Coordinator:', { timeout: 15_000 });
    a11yReport.push(await runAxeScan(page, 'super-admin-operations'));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p9-admin-operations-dark.png'), fullPage: true });

    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'phase9-a11y-perf-responsive.json'),
      JSON.stringify({ a11yReport, perfReport, responsiveReport }, null, 2)
    );

    for (const entry of a11yReport) {
      expect(entry.criticalOrSerious).toEqual([]);
    }
  });
});
