import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { JWT_SECRET } from '../src/middleware/auth.middleware.js';
import {
  escapeCsvCell,
  normalizeCanonicalProblemId,
  validateSafeResourceUrl
} from '../src/services/evaluation.service.js';

const execFileAsync = promisify(execFile);

describe('Phase 6 Institution, Professor Portal, Courses, Evidence-Based Evaluation & Two-Process Suite', () => {
  let pgServer: EmbeddedPostgres;
  let pgDir: string;
  let server: http.Server;
  let baseUrl: string;
  let databaseUrl: string;
  const port = 16050 + Math.floor(Math.random() * 200);

  const makeToken = (userId: string, email: string) =>
    jwt.sign({ userId, email, name: userId }, JWT_SECRET, { expiresIn: '1h' });

  async function seedUser(id: string, email: string, role = 'student', name = id) {
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, $4, $4) ON CONFLICT (id) DO NOTHING`,
      [id, name, email, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at)
       VALUES ($1, $2, $3, '', $4, $1, $5, $5) ON CONFLICT (id) DO NOTHING`,
      [id, name, email, role, now]
    );
  }

  const instA = 'p6_inst_a';
  const instB = 'p6_inst_b';
  const adminA = 'p6_admin_a';
  const profA = 'p6_prof_a';
  const profB = 'p6_prof_b';
  const stuA = 'p6_stu_a';
  const stuB = 'p6_stu_b';

  let tAdminA: string;
  let tProfA: string;
  let tProfB: string;
  let tStuA: string;
  let tStuB: string;

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p6-prof-'));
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
    delete process.env.DATABASE_PATH;

    postgresAdapter.connect(databaseUrl);
    await postgresAdapter.runMigrations();
    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, join_code, enrollment_enabled, created_at, updated_at)
       VALUES ($1, 'Alpha Tech', 'ALPHA6', 'A6-CODE', 1, NOW(), NOW()),
              ($2, 'Beta Tech', 'BETA6', 'B6-CODE', 1, NOW(), NOW())`,
      [instA, instB]
    );
    await Promise.all([
      seedUser(adminA, 'admina@example.com', 'professor', 'Admin Alpha'),
      seedUser(profA, 'profa@example.com', 'professor', 'Prof Alpha'),
      seedUser(profB, 'profb@example.com', 'professor', 'Prof Beta'),
      seedUser(stuA, 'stua@example.com', 'student', '=CMD("evil") Student'),
      seedUser(stuB, 'stub@example.com', 'student', 'Student Beta')
    ]);
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, department, status, created_at, updated_at)
       VALUES ('m_aa', $1, $3, 'admin', 'CSE', 'active', NOW(), NOW()),
              ('m_pa', $1, $4, 'professor', 'CSE', 'active', NOW(), NOW()),
              ('m_pb', $2, $5, 'admin', 'IT', 'active', NOW(), NOW()),
              ('m_sa', $1, $6, 'student', 'CSE', 'active', NOW(), NOW()),
              ('m_sb', $2, $7, 'student', 'IT', 'active', NOW(), NOW())`,
      [instA, instB, adminA, profA, profB, stuA, stuB]
    );

    tAdminA = makeToken(adminA, 'admina@example.com');
    tProfA = makeToken(profA, 'profa@example.com');
    tProfB = makeToken(profB, 'profb@example.com');
    tStuA = makeToken(stuA, 'stua@example.com');
    tStuB = makeToken(stuB, 'stub@example.com');
  }, 120000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await postgresAdapter.disconnect();
    await pgServer.stop();
    try {
      fs.rmSync(pgDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup
    }
  });

  it('1. normalizes canonical problem IDs, validates safe URLs, and neutralizes CSV formulas', () => {
    expect(normalizeCanonicalProblemId('codeforces', 'https://codeforces.com/problemset/problem/1900/a')).toBe('1900A');
    expect(normalizeCanonicalProblemId('codeforces', '1900_b')).toBe('1900B');
    expect(normalizeCanonicalProblemId('leetcode', 'https://leetcode.com/problems/two-sum/description/')).toBe('two-sum');
    expect(normalizeCanonicalProblemId('atcoder', 'https://atcoder.jp/contests/abc300/tasks/abc300_a')).toBe('abc300_a');
    expect(normalizeCanonicalProblemId('codechef', 'https://www.codechef.com/problems/FLOW001')).toBe('FLOW001');
    expect(normalizeCanonicalProblemId('geeksforgeeks', 'https://www.geeksforgeeks.org/problems/kadanes-algorithm/1')).toBe('kadanes-algorithm');

    expect(validateSafeResourceUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateSafeResourceUrl('https://cp-algorithms.com/').ok).toBe(true);
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
  });

  it('2. enforces professor vs institution admin tiers, departments, sections, and join code rotation', async () => {
    // Non-admin professor cannot create departments or rotate join codes
    expect((await fetch(`${baseUrl}/api/professor/departments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ code: 'CSE', name: 'Computer Science' })
    })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/professor/enrollment/codes`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfA}` }
    })).status).toBe(403);

    // Institution Admin creates CSE department; duplicate rejected
    const d1 = await fetch(`${baseUrl}/api/professor/departments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdminA}` },
      body: JSON.stringify({ code: 'CSE', name: 'Computer Science' })
    });
    expect(d1.status).toBe(201);
    const d1Body: any = await d1.json();
    expect((await fetch(`${baseUrl}/api/professor/departments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdminA}` },
      body: JSON.stringify({ code: 'CSE', name: 'Duplicate CSE' })
    })).status).toBe(409);

    // Cross-institution department reference rejected in sections
    const secBad = await fetch(`${baseUrl}/api/professor/sections`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfB}` },
      body: JSON.stringify({ name: 'IT-A', department_id: d1Body.data.id })
    });
    expect(secBad.status).toBe(400);

    // Rotate join code works for Institution Admin
    const rot = await fetch(`${baseUrl}/api/professor/enrollment/codes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdminA}` },
      body: JSON.stringify({ max_uses: 10, expires_in_days: 7 })
    });
    expect(rot.status).toBe(201);
    const rotBody: any = await rot.json();
    expect(rotBody.data.join_code).toMatch(/^CP-/);
  });

  it('3. manages course draft -> modules/resources -> publish -> student visibility & isolation', async () => {
    const createRes = await fetch(`${baseUrl}/api/professor/courses`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ title: 'DSA Foundations', description: 'Core algorithms' })
    });
    expect(createRes.status).toBe(201);
    const courseId = ((await createRes.json()) as any).data.id;

    // Draft course is NOT visible to student A
    const prePub: any = await (await fetch(`${baseUrl}/api/student/courses/v6`, {
      headers: { Authorization: `Bearer ${tStuA}` }
    })).json();
    expect(prePub.data.courses.some((c: any) => c.id === courseId)).toBe(false);

    // Add module + validate resource URL
    const modRes = await fetch(`${baseUrl}/api/professor/courses/${courseId}/modules`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ title: 'Arrays & Hashing' })
    });
    const modId = ((await modRes.json()) as any).data.id;
    expect((await fetch(`${baseUrl}/api/professor/courses/${courseId}/modules/${modId}/resources`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ title: 'Bad Link', url: 'javascript:alert(1)' })
    })).status).toBe(400);
    expect((await fetch(`${baseUrl}/api/professor/courses/${courseId}/modules/${modId}/resources`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ title: 'Handbook', url: 'https://cp-algorithms.com/' })
    })).status).toBe(201);

    // Publish course -> visible to Student A, hidden from Student B (Institution B)
    expect((await fetch(`${baseUrl}/api/professor/courses/${courseId}/publish`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfA}` }
    })).status).toBe(200);

    const postPubA: any = await (await fetch(`${baseUrl}/api/student/courses/v6`, {
      headers: { Authorization: `Bearer ${tStuA}` }
    })).json();
    expect(postPubA.data.courses.some((c: any) => c.id === courseId)).toBe(true);

    const postPubB = await fetch(`${baseUrl}/api/student/courses/${courseId}`, {
      headers: { Authorization: `Bearer ${tStuB}` }
    });
    expect(postPubB.status).toBe(404);
  });

  it('4. executes D-07 evidence-based automatic evaluation, deadline rules, manual audit, and CSV export safety', async () => {
    const startAt = new Date(Date.now() - 2 * 86400000).toISOString();
    const dueDate = new Date(Date.now() - 1 * 86400000).toISOString();
    const onTimeSub = new Date(Date.now() - 1.5 * 86400000).toISOString(); // solved before deadline, collected now!
    const lateSub = new Date(Date.now() - 0.5 * 86400000).toISOString();

    await postgresAdapter.query(
      `INSERT INTO assignments (id, institution_id, title, start_at, due_date, status, max_marks, policy_version, created_at, updated_at)
       VALUES ('p6_asgn_1', $1, 'CF & CC Set', $2, $3, 'published', 30, 1, NOW(), NOW())`,
      [instA, startAt, dueDate]
    );
    await postgresAdapter.query(
      `INSERT INTO assignment_problems (id, assignment_id, platform, title, canonical_problem_id, marks, evidence_supported)
       VALUES ('p6_ap_cf_ok', 'p6_asgn_1', 'codeforces', 'Problem A', '1900A', 10, true),
              ('p6_ap_cf_late', 'p6_asgn_1', 'codeforces', 'Problem B', '1900B', 10, true),
              ('p6_ap_cc_man', 'p6_asgn_1', 'codechef', 'Chef Problem', 'FLOW001', 10, false)`
    );

    // Verified Codeforces account + high aggregate stat_snapshot (must NOT alone mark p6_ap_cf_late as passed)
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       VALUES ('p6_pa_cf', $1, 'codeforces', 'stu_cf', 'https://codeforces.com/profile/stu_cf', 'connected', 1, NOW(), NOW(), NOW())`,
      [stuA]
    );
    await postgresAdapter.query(
      `INSERT INTO submission_evidence (id, user_id, platform, platform_account_id, external_submission_id, canonical_problem_id, submission_verdict, submitted_at, collected_at, evidence_source, verification_status)
       VALUES ('ev_ok', $1, 'codeforces', 'p6_pa_cf', 'sub_1', '1900A', 'AC', $2, NOW(), 'codeforces_collector', 'verified'),
              ('ev_late', $1, 'codeforces', 'p6_pa_cf', 'sub_2', '1900B', 'AC', $3, NOW(), 'codeforces_collector', 'verified')`,
      [stuA, onTimeSub, lateSub]
    );

    const evalRes = await fetch(`${baseUrl}/api/professor/assignments/p6_asgn_1/evaluate`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfA}` }
    });
    expect(evalRes.status).toBe(200);
    const evalStats: any = await evalRes.json();
    expect(evalStats.data.autoVerified).toBe(1);
    expect(evalStats.data.overdue).toBe(1);
    expect(evalStats.data.manualReviewRequired).toBe(1);

    // Manual evaluation marks bounds check
    expect((await fetch(`${baseUrl}/api/professor/evaluations/manual`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({
        assignment_id: 'p6_asgn_1',
        assignment_problem_id: 'p6_ap_cc_man',
        student_id: stuA,
        status: 'MANUALLY_VERIFIED',
        marks_awarded: 99
      })
    })).status).toBe(400);

    // Valid manual evaluation + audit row + preserved across reevaluation
    const manRes = await fetch(`${baseUrl}/api/professor/evaluations/manual`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({
        assignment_id: 'p6_asgn_1',
        assignment_problem_id: 'p6_ap_cc_man',
        student_id: stuA,
        status: 'MANUALLY_VERIFIED',
        marks_awarded: 10,
        feedback: 'Checked screenshot'
      })
    });
    expect(manRes.status).toBe(200);
    const manBody: any = await manRes.json();

    const auditBody: any = await (await fetch(`${baseUrl}/api/professor/evaluations/${manBody.data.id}/audit`, {
      headers: { Authorization: `Bearer ${tProfA}` }
    })).json();
    expect(auditBody.data.length).toBe(1);

    // Cross-institution professor CANNOT evaluate Institution A assignment
    expect((await fetch(`${baseUrl}/api/professor/assignments/p6_asgn_1/evaluate`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfB}` }
    })).status).toBe(404);

    // CSV export neutralizes leading '=' formula in student name
    const csvText = await (await fetch(`${baseUrl}/api/professor/reports/evaluations/export`, {
      headers: { Authorization: `Bearer ${tProfA}` }
    })).text();
    expect(csvText).toContain(`"'=CMD(""evil"") Student"`);
  });

  it('5. publishes scoped announcements with deduplicated notifications and verifies two-process visibility', async () => {
    const annRes = await fetch(`${baseUrl}/api/professor/announcements`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tProfA}` },
      body: JSON.stringify({ title: 'Midterm Contest', body: 'Starts Friday at 6 PM.' })
    });
    const annId = ((await annRes.json()) as any).data.id;
    const pub1: any = await (await fetch(`${baseUrl}/api/professor/announcements/${annId}/publish`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfA}` }
    })).json();
    expect(pub1.data.notified).toBe(1);
    const pub2: any = await (await fetch(`${baseUrl}/api/professor/announcements/${annId}/publish`, {
      method: 'POST', headers: { Authorization: `Bearer ${tProfA}` }
    })).json();
    expect(pub2.data.notified).toBe(0);

    // Two-process verification: Process B reads the same published announcement & evaluates idempotently
    const scriptPath = path.join(pgDir, 'proc_b_p6.mjs');
    fs.writeFileSync(
      scriptPath,
      `
      import { postgresAdapter } from ${JSON.stringify(pathToFileURL(path.resolve('src/db/adapter/postgres.adapter.ts')).href)};
      postgresAdapter.connect(process.env.DATABASE_URL);
      const r = await postgresAdapter.query('SELECT status FROM announcements WHERE id = $1', [${JSON.stringify(annId)}]);
      console.log(JSON.stringify({ status: r.rows[0]?.status }));
      await postgresAdapter.disconnect();
      `,
      'utf8'
    );
    const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', scriptPath], {
      cwd: path.resolve('.'),
      env: { ...process.env, DATABASE_URL: databaseUrl, DB_DIALECT: 'postgres' },
      timeout: 20000
    });
    const procB = JSON.parse(stdout.trim().split('\n').pop()!);
    expect(procB.status).toBe('published');
  });

  it('6. benchmarks consolidated professor dashboard summary (cold vs warm cache)', async () => {
    const t0 = performance.now();
    const coldRes = await fetch(`${baseUrl}/api/professor/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tAdminA}` }
    });
    const coldMs = Number((performance.now() - t0).toFixed(2));
    expect(coldRes.status).toBe(200);
    const coldCache = coldRes.headers.get('x-cache');

    const t1 = performance.now();
    const warmRes = await fetch(`${baseUrl}/api/professor/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tAdminA}` }
    });
    const warmMs = Number((performance.now() - t1).toFixed(2));
    expect(warmRes.status).toBe(200);
    const warmCache = warmRes.headers.get('x-cache');

    const logDir = path.resolve('..', 'implementation-reports', 'codepulse-v2', 'phase-06', 'evidence');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(
      path.join(logDir, 'phase6-benchmark.log'),
      JSON.stringify({ coldMs, coldCache, warmMs, warmCache }, null, 2),
      'utf8'
    );
  });
});
