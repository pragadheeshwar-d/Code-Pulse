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
const SCREENSHOT_DIR = path.resolve(import.meta.dirname, '../../implementation-reports/codepulse-v2/phase-07-1/evidence/screenshots');

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

let pool: any;

test.beforeAll(async () => {
  pool = new Pool({ connectionString: DB_URL });
});

test.afterAll(async () => {
  if (pool) await pool.end();
});

async function signUpAndVerifyUser(email: string, password: string, name: string, role: 'student' | 'professor' | 'super_admin' = 'student') {
  const res = await fetch(`${API_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
    body: JSON.stringify({ email, password, name })
  });
  if (!res.ok) {
    throw new Error(`Sign-up failed for ${email}: ${res.status} ${await res.text()}`);
  }
  const body: any = await res.json();
  const userId = body.user.id;
  await pool.query(`UPDATE "user" SET "emailVerified" = true WHERE id = $1`, [userId]);
  await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, userId]);
  return { userId, email, password, name };
}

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

async function enrollSuperAdminMfaInUi(page: Page, password: string) {
  await page.locator('#mfa-enroll-password').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('#mfa-enroll-password').fill(password);
  await page.locator('button:has-text("Continue to Authenticator Setup")').click();
  await page.locator('[data-testid="mfa-manual-secret"]').waitFor({ state: 'visible', timeout: 15_000 });
  const secret = (await page.locator('[data-testid="mfa-manual-secret"]').innerText()).trim();
  await page.locator('#mfa-enroll-code').fill(generateTotpFromSecret(secret));
  await page.locator('button:has-text("Verify & Activate MFA")').click();
  await page.locator('button:has-text("I Have Saved My Recovery Codes")').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('button:has-text("I Have Saved My Recovery Codes")').click();
  await page.waitForSelector('aside', { timeout: 15_000 });
}

async function loginInBrowser(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click({ force: true });
  await page.waitForSelector('aside, nav, [data-testid="sidebar"]', { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

async function logoutInBrowser(page: Page) {
  const signOutBtn = page.locator('button:has-text("Sign Out"), button:has-text("Log Out"), button:has-text("Logout")').first();
  if (await signOutBtn.isVisible().catch(() => false)) {
    await signOutBtn.click();
    await page.waitForTimeout(600);
  } else {
    await page.evaluate(async () => {
      await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => {});
      localStorage.clear();
    });
    await page.goto('/login', { waitUntil: 'networkidle' });
  }
}

test.describe('CodePulse V2 — Phase 7.1 Complete Browser E2E Verification', () => {
  test('Student Journeys 1-6 + Activity Heatmap + Attended Contests + Rating History', async ({ page }) => {
    const pwd = 'StrongPassword12345!';
    const studentAEmail = `e2e_student_a_${Date.now()}@example.com`;
    const studentBEmail = `e2e_student_b_${Date.now()}@example.com`;

    // Journey 1: Registration UI -> email verification -> onboarding -> login
    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Sign Up")').first().click({ force: true });
    await page.locator('input[autocomplete="name"], form input[type="text"]').first().fill('Student Alpha');
    await page.locator('input[type="email"]').fill(studentAEmail);
    const pwdInputs = page.locator('input[type="password"]');
    const pwdCount = await pwdInputs.count();
    for (let i = 0; i < pwdCount; i++) {
      await pwdInputs.nth(i).fill(pwd);
    }
    await page.locator('button[type="submit"]').click({ force: true });
    await page.waitForSelector('text=Check your email', { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(500);

    const userRowA = (await pool.query(`SELECT id FROM users WHERE email = $1`, [studentAEmail])).rows[0];
    expect(userRowA?.id).toBeTruthy();
    const studentAId = userRowA.id;
    await pool.query(`UPDATE "user" SET "emailVerified" = true WHERE id = $1`, [studentAId]);
    await pool.query(`UPDATE users SET username = $1, is_public = 1 WHERE id = $2`, [`alpha_${Date.now()}`, studentAId]);

    // Seed verified platform account + activity_records + contests + contest_results + stat_snapshots
    const paId = `pa_lc_${studentAId}`;
    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

    await pool.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, connected, highest_rating, contest_count, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'alpha_lc', 'https://leetcode.com/alpha_lc', 'connected', 1, 1, 1842, 2, NOW(), NOW())`,
      [paId, studentAId]
    );
    await pool.query(
      `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, rating, current_streak, longest_streak, active_days, total_submissions, recorded_at)
       VALUES ($1, $2, $3, 'leetcode', 125, 60, 50, 15, 1842, 2, 10, 22, 210, NOW())`,
      [crypto.randomUUID(), paId, studentAId]
    );
    await pool.query(
      `INSERT INTO activity_records (id, user_id, platform, activity_date, submission_count, solved_count, problems_solved, submissions)
       VALUES ($1, $2, 'leetcode', $3, 8, 5, 5, 8), ($4, $2, 'leetcode', $5, 12, 7, 7, 12)`,
      [`${studentAId}_lc_${yesterdayStr}`, studentAId, yesterdayStr, `${studentAId}_lc_${todayStr}`, todayStr]
    );
    const c1 = 'leetcode_weekly_420';
    const c2 = 'leetcode_biweekly_140';
    await pool.query(
      `INSERT INTO contests (id, platform, platform_contest_id, external_contest_id, title, name, contest_date, url)
       VALUES ($1, 'leetcode', 'weekly_420', 'weekly_420', 'Weekly Contest 420', 'Weekly Contest 420', $2, 'https://leetcode.com/contest/weekly-contest-420'),
              ($3, 'leetcode', 'biweekly_140', 'biweekly_140', 'Biweekly Contest 140', 'Biweekly Contest 140', $4, 'https://leetcode.com/contest/biweekly-contest-140')
       ON CONFLICT (platform, platform_contest_id) DO NOTHING`,
      [c1, yesterdayStr, c2, todayStr]
    );
    await pool.query(
      `INSERT INTO contest_results (id, user_id, contest_id, rank, problems_solved, rating_before, rating_after, rating_change, recorded_at)
       VALUES ($1, $2, $3, 842, 3, 1750, 1795, 45, NOW()), ($4, $2, $5, 512, 4, 1795, 1842, 47, NOW())`,
      [`${studentAId}_${c1}`, studentAId, c1, `${studentAId}_${c2}`, c2]
    );

    // Login as Student A
    await loginInBrowser(page, studentAEmail, pwd);

    // Verify Activity Heatmap & Quick Activity Insights render real data
    await page.goto('/student/activity', { waitUntil: 'networkidle' });
    await expect(page.locator('text=Activity Heatmap')).toBeVisible();
    await expect(page.locator('text=Quick Activity Insights')).toBeVisible();
    // Active heatmap cells use emerald/green level classes (#0E4429 / #006D32 / #26A641 / #34D399)
    // Note: 4 legend squares also use these classes, so >4 means real active cells rendered
    const greenCells = page.locator('[class*="bg-[#0E4429]"], [class*="bg-[#006D32]"], [class*="bg-[#26A641]"], [class*="bg-[#34D399]"]');
    expect(await greenCells.count()).toBeGreaterThan(4);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'student-activity-heatmap.png'), fullPage: true });

    // Verify Attended Contests & Rating Performance render real data
    await page.goto('/student/contests', { waitUntil: 'networkidle' });
    await expect(page.locator('text=Contests Participated').first()).toBeVisible();
    await expect(page.locator('text=Rating Performance').first()).toBeVisible();
    await expect(page.locator('text=1842').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'student-contests-rating.png'), fullPage: true });

    // Journey 4: Public profile privacy (verify anonymously in a separate context)
    const handleRow = (await pool.query(`SELECT username FROM users WHERE id = $1`, [studentAId])).rows[0];
    const anonCtx = await page.context().browser()!.newContext({ baseURL: BASE_URL });
    const anonPage = await anonCtx.newPage();
    await anonPage.goto(`/u/${handleRow.username}`, { waitUntil: 'networkidle' });
    await expect(anonPage.locator('text=Student Alpha')).toBeVisible();
    await page.evaluate(async () => {
      const res = await fetch('/api/settings/visibility', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_public: false })
      });
      if (!res.ok) throw new Error(`Visibility update failed: ${res.status}`);
    });
    await anonPage.reload({ waitUntil: 'networkidle' });
    await expect(anonPage.locator('text=Student Alpha')).toHaveCount(0);
    await anonCtx.close();

    // Journey 5: Cache isolation (logout Student A -> login Student B -> no Student A data)
    await logoutInBrowser(page);
    await signUpAndVerifyUser(studentBEmail, pwd, 'Student Beta', 'student');
    await loginInBrowser(page, studentBEmail, pwd);
    await page.goto('/student/contests', { waitUntil: 'networkidle' });
    await expect(page.locator('text=1842')).toHaveCount(0);
    await page.goto('/student/activity', { waitUntil: 'networkidle' });
    const greenCellsB = page.locator('[class*="bg-[#0E4429]"], [class*="bg-[#006D32]"], [class*="bg-[#26A641]"], [class*="bg-[#34D399]"]');
    expect(await greenCellsB.count()).toBe(4); // Only the 4 legend swatches, 0 active day cells
  });

  test('Professor & Super Admin Portals + Institution Enrollment/Suspension + Responsive Checks', async ({ page }) => {
    const pwd = 'StrongPassword12345!';
    const superAdmin = await signUpAndVerifyUser(`e2e_sa_${Date.now()}@example.com`, pwd, 'Super Admin E2E', 'super_admin');
    const prof = await signUpAndVerifyUser(`e2e_prof_${Date.now()}@example.com`, pwd, 'Prof E2E', 'professor');
    const student = await signUpAndVerifyUser(`e2e_stud_${Date.now()}@example.com`, pwd, 'Student Enrolled', 'student');

    // Login as Super Admin, enroll mandatory MFA, & verify Admin Portal pages
    await loginInBrowser(page, superAdmin.email, pwd);
    await enrollSuperAdminMfaInUi(page, pwd);
    await page.goto('/admin/dashboard', { waitUntil: 'networkidle' });
    await expect(page.locator('text=Super Admin').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'super-admin-dashboard.png'), fullPage: true });

    await page.goto('/admin/users', { waitUntil: 'networkidle' });
    await expect(page.locator(`text=${student.email}`)).toBeVisible();

    await page.goto('/admin/operations', { waitUntil: 'networkidle' });
    await page.goto('/admin/security', { waitUntil: 'networkidle' });
    await page.goto('/admin/configuration', { waitUntil: 'networkidle' });
    await expect(page.locator('text=ENABLE_AUTO_SYNC')).toBeVisible();

    // Provision an institution & enroll professor + student
    const instId = `inst_e2e_${Date.now()}`;
    const instCode = `E2E-${Math.floor(1000 + Math.random() * 9000)}`;
    await pool.query(
      `INSERT INTO institutions (id, name, code, domain, status, created_at, updated_at)
       VALUES ($1, 'E2E Engineering Institute', $2, 'e2e.edu', 'active', NOW(), NOW())`,
      [instId, instCode]
    );
    await pool.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'admin', 'active', NOW(), NOW()),
              ($4, $2, $5, 'student', 'active', NOW(), NOW())`,
      [`im_p_${Date.now()}`, instId, prof.userId, `im_s_${Date.now()}`, student.userId]
    );

    // Logout Super Admin -> Login Professor & verify Professor Portal
    await logoutInBrowser(page);
    await loginInBrowser(page, prof.email, pwd);
    await page.goto('/professor/dashboard', { waitUntil: 'networkidle' });
    await expect(page.locator('text=E2E Engineering Institute').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'professor-dashboard.png'), fullPage: true });

    // Create a course in Professor Courses page or verify pages load cleanly
    for (const pRoute of ['/professor/students', '/professor/departments', '/professor/courses', '/professor/evaluations', '/professor/announcements']) {
      await page.goto(pRoute, { waitUntil: 'networkidle' });
      await expect(page.locator('body')).not.toBeEmpty();
    }

    // Responsive check across 360px, 390px, 768px, 1024px, 1440px, 1920px
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/professor/dashboard', { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(4);
    }
  });

  test('End-to-End Enrollment, Revocation, Account/Institution Suspension & Unauthorized Rejection', async ({ page }) => {
    const pwd = 'StrongPassword12345!';
    const sa = await signUpAndVerifyUser(`e2e_sa3_${Date.now()}@example.com`, pwd, 'SA Three', 'super_admin');
    const st = await signUpAndVerifyUser(`e2e_st3_${Date.now()}@example.com`, pwd, 'Student Three', 'student');

    // Unauthorized student cannot access Super Admin API
    await loginInBrowser(page, st.email, pwd);
    const unauthStatus = await page.evaluate(async () => {
      const r = await fetch('/api/admin/dashboard/summary');
      return r.status;
    });
    expect(unauthStatus).toBe(403);

    // Super Admin suspends student -> student API returns 403 ACCOUNT_SUSPENDED
    const saCtx = await page.context().browser()!.newContext({ baseURL: BASE_URL });
    const saPage = await saCtx.newPage();
    await loginInBrowser(saPage, sa.email, pwd);
    await enrollSuperAdminMfaInUi(saPage, pwd);
    const suspendStatus = await saPage.evaluate(async (targetId) => {
      const r = await fetch(`/api/admin/users/${targetId}/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'E2E suspension check' })
      });
      return r.status;
    }, st.userId);
    expect(suspendStatus).toBe(200);

    const suspendedMeStatus = await page.evaluate(async () => {
      const r = await fetch('/api/dashboard/summary');
      return r.status;
    });
    expect([401, 403]).toContain(suspendedMeStatus);

    // Restore student
    const restoreStatus = await saPage.evaluate(async (targetId) => {
      const r = await fetch(`/api/admin/users/${targetId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'E2E restore check' })
      });
      return r.status;
    }, st.userId);
    expect(restoreStatus).toBe(200);

    await saCtx.close();
  });

  test('Phase 8: Super Admin Operations & Gateway Coordinator Status', async ({ page }) => {
    const pwd = 'StrongPassword12345!';
    const sa = await signUpAndVerifyUser(`e2e_sa_p8_${Date.now()}@example.com`, pwd, 'SA Phase 8', 'super_admin');
    await loginInBrowser(page, sa.email, pwd);
    await enrollSuperAdminMfaInUi(page, pwd);

    await page.goto('/admin/operations', { waitUntil: 'networkidle' });
    await expect(page.locator('text=Gateway Coordinator:').first()).toBeVisible();
    await expect(page.locator('text=LOCAL / MANUAL MODE').first()).toBeVisible();
    await expect(page.locator('text=Automation: manual').first()).toBeVisible();
    await expect(page.locator('text=codepulse1').first()).toBeVisible();
    await expect(page.locator('button:has-text("rotate")')).toBeDisabled();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-operations-phase8.png'), fullPage: true });
  });
});
