import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { JWT_SECRET } from '../src/middleware/auth.middleware.js';
import { AnalyticsService } from '../src/services/analytics.service.js';

describe('Phase 5 Student/Public Portal, D-04 Direct Enrollment, Isolation & Benchmark Suite', () => {
  let pgServer: EmbeddedPostgres;
  let pgDir: string;
  let server: http.Server;
  let baseUrl: string;
  const port = 15810 + Math.floor(Math.random() * 200);

  const makeToken = (userId: string, email: string) =>
    jwt.sign({ userId, email, name: userId }, JWT_SECRET, { expiresIn: '1h' });

  async function seedUser(id: string, email: string, name = id) {
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, $4, $4) ON CONFLICT (id) DO NOTHING`,
      [id, name, email, now]
    );
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at)
       VALUES ($1, $2, $3, '', 'student', $1, $4, $4) ON CONFLICT (id) DO NOTHING`,
      [id, name, email, now]
    );
  }

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p5-student-'));
    pgServer = new EmbeddedPostgres({
      databaseDir: path.join(pgDir, 'pgdata'),
      user: 'postgres',
      password: 'password',
      port,
      persistent: false
    });
    await pgServer.initialise();
    await pgServer.start();

    const databaseUrl = `postgresql://postgres:password@127.0.0.1:${port}/postgres`;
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

  it('1. excludes GitHub contribution rows from coding solved-problem totals', async () => {
    const uid = 'p5_gh_sep';
    await seedUser(uid, 'p5gh@example.com');
    const now = new Date().toISOString();
    await postgresAdapter.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'lc_u', 'https://leetcode.com/u/lc_u/', 'connected', 1, $3, $3, $3),
              ($4, $2, 'github', 'gh_u', 'https://github.com/gh_u', 'connected', 1, $3, $3, $3)`,
      [`pa_${uid}_lc`, uid, now, `pa_${uid}_gh`]
    );
    await postgresAdapter.query(
      `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, recorded_at)
       VALUES ($1, $2, $3, 'leetcode', 120, $4),
              ($5, $6, $3, 'github', 999, $4)`,
      [`ss_${uid}_lc`, `pa_${uid}_lc`, uid, now, `ss_${uid}_gh`, `pa_${uid}_gh`]
    );

    const analytics = new AnalyticsService();
    const overview = await analytics.getDashboardOverview(uid);
    expect(overview.total_problems).toBe(120);
    const history = await analytics.getProblemsSolvedHistory(uid, '30d');
    if (history.length > 0) {
      expect(history[history.length - 1].cumulative).toBe(120);
    }
  });

  it('2. enforces D-04 direct enrollment code rules, concurrent usage limit, role safety, and revocation isolation', async () => {
    const instA = 'inst_p5_a';
    const instB = 'inst_p5_b';
    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, join_code, enrollment_enabled, join_code_revoked, join_code_max_uses, join_code_used_count, created_at, updated_at)
       VALUES ($1, 'Campus Alpha', 'ALPHA', 'ALPHA-2026', 1, false, 2, 0, NOW(), NOW()),
              ($2, 'Campus Beta', 'BETA', 'BETA-2026', 1, false, NULL, 0, NOW(), NOW()),
              ('inst_revoked', 'Revoked Inst', 'REV', 'REV-CODE', 1, true, NULL, 0, NOW(), NOW()),
              ('inst_expired', 'Expired Inst', 'EXP', 'EXP-CODE', 1, false, NULL, 0, NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [instA, instB]
    );
    await postgresAdapter.query(
      `UPDATE institutions SET join_code_expires_at = NOW() - INTERVAL '1 day' WHERE id = 'inst_expired'`
    );
    await postgresAdapter.query(
      `INSERT INTO assignments (id, institution_id, title, status, created_at, updated_at)
       VALUES ('asgn_a1', $1, 'Alpha HW 1', 'published', NOW(), NOW()),
              ('asgn_b1', $2, 'Beta HW 1', 'published', NOW(), NOW())`,
      [instA, instB]
    );

    const s1 = 'p5_s1', s2 = 'p5_s2', s3 = 'p5_s3', s4 = 'p5_s4';
    await Promise.all([
      seedUser(s1, 's1@example.com'),
      seedUser(s2, 's2@example.com'),
      seedUser(s3, 's3@example.com'),
      seedUser(s4, 's4@example.com')
    ]);
    const t1 = makeToken(s1, 's1@example.com');
    const t2 = makeToken(s2, 's2@example.com');
    const t3 = makeToken(s3, 's3@example.com');
    const t4 = makeToken(s4, 's4@example.com');

    // Invalid, revoked, expired code checks
    expect((await fetch(`${baseUrl}/api/enrollment/join`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
      body: JSON.stringify({ join_code: 'NOPE-999' })
    })).status).toBe(404);
    expect((await fetch(`${baseUrl}/api/enrollment/join`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
      body: JSON.stringify({ join_code: 'REV-CODE' })
    })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/enrollment/join`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
      body: JSON.stringify({ join_code: 'EXP-CODE' })
    })).status).toBe(410);

    // Concurrent redemption against max_uses = 2 with 4 students
    const race = await Promise.all([t1, t2, t3, t4].map((tok) =>
      fetch(`${baseUrl}/api/enrollment/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ join_code: 'ALPHA-2026', role: 'professor', department: 'CSE' })
      })
    ));
    const okCount = race.filter((r) => r.status === 201).length;
    const conflictCount = race.filter((r) => r.status === 409).length;
    expect(okCount).toBe(2);
    expect(conflictCount).toBe(2);

    // Pick one enrolled student & verify role is forced to 'student'
    const memRow = (await postgresAdapter.query(
      `SELECT user_id, role FROM institution_members WHERE institution_id = $1 AND status = 'active' LIMIT 1`,
      [instA]
    )).rows[0] as any;
    expect(memRow.role).toBe('student');
    const enrolledToken = makeToken(memRow.user_id, `${memRow.user_id}@example.com`);

    // Duplicate enrollment rejected
    const dupRes = await fetch(`${baseUrl}/api/enrollment/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${enrolledToken}` },
      body: JSON.stringify({ join_code: 'BETA-2026' })
    });
    expect(dupRes.status).toBe(409);

    // Campus assignments & leaderboard strictly scoped to Campus Alpha
    const asgnBody: any = await (await fetch(`${baseUrl}/api/assignments`, {
      headers: { Authorization: `Bearer ${enrolledToken}` }
    })).json();
    expect(asgnBody.data.map((a: any) => a.id)).toEqual(['asgn_a1']);

    const lbRes = await fetch(`${baseUrl}/api/campus/leaderboard`, {
      headers: { Authorization: `Bearer ${enrolledToken}` }
    });
    expect(lbRes.status).toBe(200);
    const lbBody: any = await lbRes.json();
    expect(lbBody.data.institution_id).toBe(instA);

    // Courses endpoint honest Phase 6 boundary
    const coursesBody: any = await (await fetch(`${baseUrl}/api/student/courses`, {
      headers: { Authorization: `Bearer ${enrolledToken}` }
    })).json();
    expect(coursesBody.data.enrolled).toBe(true);
    expect(coursesBody.data.phase6Pending).toBe(true);

    // Leave institution -> preserves row as 'removed' and immediately revokes access
    const leaveRes = await fetch(`${baseUrl}/api/enrollment/leave`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${enrolledToken}` }
    });
    expect(leaveRes.status).toBe(200);

    const histMem = (await postgresAdapter.query(
      `SELECT status FROM institution_members WHERE user_id = $1 AND institution_id = $2`,
      [memRow.user_id, instA]
    )).rows[0] as any;
    expect(histMem.status).toBe('removed');

    expect((await fetch(`${baseUrl}/api/campus/leaderboard`, {
      headers: { Authorization: `Bearer ${enrolledToken}` }
    })).status).toBe(403);
    const postLeaveAsgn: any = await (await fetch(`${baseUrl}/api/assignments`, {
      headers: { Authorization: `Bearer ${enrolledToken}` }
    })).json();
    expect(postLeaveAsgn.data).toEqual([]);
  });

  it('3. persists onboarding state and enforces notification ownership', async () => {
    const uA = 'p5_onb_a';
    const uB = 'p5_onb_b';
    await Promise.all([seedUser(uA, 'onba@example.com'), seedUser(uB, 'onbb@example.com')]);
    const tA = makeToken(uA, 'onba@example.com');
    const tB = makeToken(uB, 'onbb@example.com');

    await fetch(`${baseUrl}/api/student/onboarding`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tA}` },
      body: JSON.stringify({
        current_step: 'dashboard',
        completed_steps: ['profile', 'platforms'],
        skipped_institution: true,
        is_completed: true
      })
    });
    const getOnb: any = await (await fetch(`${baseUrl}/api/student/onboarding`, {
      headers: { Authorization: `Bearer ${tA}` }
    })).json();
    expect(getOnb.data.is_completed).toBe(true);
    expect(getOnb.data.skipped_institution).toBe(true);

    // Insert notification for uA
    await postgresAdapter.query(
      `INSERT INTO notifications (id, user_id, category, title, message, is_read, created_at)
       VALUES ('ntf_p5_1', $1, 'goal', 'Goal Hit', 'Nice work', false, NOW())`,
      [uA]
    );
    // uB cannot mark uA's notification read
    expect((await fetch(`${baseUrl}/api/notifications/ntf_p5_1/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tB}` }
    })).status).toBe(404);

    // uA reads notification
    expect((await fetch(`${baseUrl}/api/notifications/ntf_p5_1/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tA}` }
    })).status).toBe(200);
    const ntfBody: any = await (await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${tA}` }
    })).json();
    expect(ntfBody.data.unreadCount).toBe(0);
  });

  it('4. benchmarks paginated campus leaderboard across 500 synthetic students', async () => {
    const inst = 'inst_p5_bench';
    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, join_code, enrollment_enabled, created_at, updated_at)
       VALUES ($1, 'Bench Campus', 'BENCH', 'BENCH-500', 1, NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [inst]
    );
    const vals: string[] = [];
    for (let i = 0; i < 500; i++) {
      vals.push(`('p5b_${i}', 'Bench ${i}', 'p5b_${i}@example.com', '', 'student', 'p5b_${i}', NOW(), NOW())`);
    }
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ${vals.join(',')} ON CONFLICT DO NOTHING`
    );
    const memVals = Array.from({ length: 500 }, (_, i) => `('pm_${i}', '${inst}', 'p5b_${i}', 'student', 'CSE', 'active', NOW(), NOW())`);
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, department, status, created_at, updated_at) VALUES ${memVals.join(',')} ON CONFLICT DO NOTHING`
    );

    const tok = makeToken('p5b_0', 'p5b_0@example.com');
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}/api/campus/leaderboard?department=CSE&limit=50&offset=0`, {
      headers: { Authorization: `Bearer ${tok}` }
    });
    const durationMs = Number((performance.now() - t0).toFixed(2));
    expect(res.status).toBe(200);
    const body: any = await res.json();
    expect(body.data.rankings.length).toBe(50);
    expect(body.data.total).toBe(500);

    const logDir = path.resolve('..', 'implementation-reports', 'codepulse-v2', 'phase-05', 'evidence');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(
      path.join(logDir, 'phase5-benchmark.log'),
      JSON.stringify({ students: 500, leaderboardPageSize: 50, durationMs }, null, 2),
      'utf8'
    );
  });
});
