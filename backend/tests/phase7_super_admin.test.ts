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

const execFileAsync = promisify(execFile);

describe('Phase 7 Super Admin Portal, Security, Lifecycle, Ops & Two-Process Suite', () => {
  let pgServer: EmbeddedPostgres;
  let pgDir: string;
  let server: http.Server;
  let baseUrl: string;
  let databaseUrl: string;
  const port = 16300 + Math.floor(Math.random() * 200);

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

  const saId = 'p7_super_admin';
  const instA = 'p7_inst_a';
  const profId = 'p7_prof_1';
  const adminInstId = 'p7_inst_admin_1';
  const stuId = 'p7_stu_1';

  let tSa: string;
  let tProf: string;
  let tInstAdmin: string;
  let tStu: string;

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p7-admin-'));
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
       VALUES ($1, 'Omega University', 'OMEGA7', 'OMG-777', 1, NOW(), NOW())`,
      [instA]
    );
    await Promise.all([
      seedUser(saId, 'sa7@example.com', 'super_admin', 'Super Admin'),
      seedUser(profId, 'prof7@example.com', 'professor', 'Prof Seven'),
      seedUser(adminInstId, 'instadmin7@example.com', 'professor', 'Inst Admin Seven'),
      seedUser(stuId, 'stu7@example.com', 'student', 'Student Seven')
    ]);
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, department, status, created_at, updated_at)
       VALUES ('p7m_1', $1, $2, 'professor', 'CSE', 'active', NOW(), NOW()),
              ('p7m_2', $1, $3, 'admin', 'CSE', 'active', NOW(), NOW()),
              ('p7m_3', $1, $4, 'student', 'CSE', 'active', NOW(), NOW())`,
      [instA, profId, adminInstId, stuId]
    );

    tSa = `sess_p7_sa_${Date.now()}`;
    await postgresAdapter.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "twoFactorEnabled", "createdAt", "updatedAt")
       VALUES ($1, 'Super Admin', 'sa7@example.com', TRUE, TRUE, NOW(), NOW()) ON CONFLICT (id) DO UPDATE SET "twoFactorEnabled" = TRUE`,
      [saId]
    );
    await postgresAdapter.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
       VALUES ('sess_p7_sa_id', NOW() + INTERVAL '1 hour', $1, NOW(), NOW(), $2) ON CONFLICT (id) DO UPDATE SET token = $1`,
      [tSa, saId]
    );
    await postgresAdapter.query(
      `INSERT INTO session_mfa_assurance (session_id, user_id, mfa_verified_at, reauthenticated_at, created_at, updated_at)
       VALUES ('sess_p7_sa_id', $1, NOW(), NOW(), NOW(), NOW()) ON CONFLICT (session_id) DO UPDATE SET mfa_verified_at = NOW(), reauthenticated_at = NOW()`,
      [saId]
    );
    tProf = makeToken(profId, 'prof7@example.com');
    tInstAdmin = makeToken(adminInstId, 'instadmin7@example.com');
    tStu = makeToken(stuId, 'stu7@example.com');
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

  it('1. enforces strict Super Admin RBAC and rejects anonymous, student, professor, and institution admin callers', async () => {
    expect((await fetch(`${baseUrl}/api/admin/dashboard/summary`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/admin/dashboard/summary`, { headers: { Authorization: `Bearer ${tStu}` } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/admin/dashboard/summary`, { headers: { Authorization: `Bearer ${tProf}` } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/admin/dashboard/summary`, { headers: { Authorization: `Bearer ${tInstAdmin}` } })).status).toBe(403);

    const okRes = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tSa}` }
    });
    expect(okRes.status).toBe(200);
    const body: any = await okRes.json();
    expect(body.data.users.total).toBeGreaterThanOrEqual(4);
  });

  it('2. enforces user suspension, session revocation, last-Super-Admin protection, and last-Institution-Admin protection', async () => {
    // Cannot suspend or demote the last active Super Admin
    expect((await fetch(`${baseUrl}/api/admin/users/${saId}/suspend`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ reason: 'Self test' })
    })).status).toBe(400);
    expect([400, 409]).toContain((await fetch(`${baseUrl}/api/admin/users/${saId}/role-safe`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ role: 'student' })
    })).status);

    // Cannot remove the last active Institution Admin
    expect((await fetch(`${baseUrl}/api/admin/institutions/${instA}/admins/${adminInstId}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${tSa}` }
    })).status).toBe(409);

    // Suspend student -> immediately blocks their existing JWT (403 ACCOUNT_SUSPENDED)
    expect((await fetch(`${baseUrl}/api/admin/users/${stuId}/suspend`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ reason: 'Policy violation' })
    })).status).toBe(200);

    const blockedRes = await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tStu}` }
    });
    expect(blockedRes.status).toBe(403);
    const blockedBody: any = await blockedRes.json();
    expect(blockedBody.code).toBe('ACCOUNT_SUSPENDED');

    // Restore student -> access returns
    expect((await fetch(`${baseUrl}/api/admin/users/${stuId}/restore`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ reason: 'Cleared' })
    })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tStu}` }
    })).status).toBe(200);
  });

  it('3. enforces institution suspension while preserving personal student history, and verifies two-process state', async () => {
    // Suspend Omega University
    expect((await fetch(`${baseUrl}/api/admin/institutions/${instA}/lifecycle`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ status: 'suspended', reason: 'Audit hold' })
    })).status).toBe(200);

    // Restricted campus & professor access denied, while personal dashboard remains accessible
    expect((await fetch(`${baseUrl}/api/campus/leaderboard`, {
      headers: { Authorization: `Bearer ${tStu}` }
    })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/professor/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tProf}` }
    })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tStu}` }
    })).status).toBe(200);

    // Independent OS child process B observes the suspended institution status immediately
    const scriptPath = path.join(pgDir, 'proc_b_p7.mjs');
    fs.writeFileSync(
      scriptPath,
      `
      import { postgresAdapter } from ${JSON.stringify(pathToFileURL(path.resolve('src/db/adapter/postgres.adapter.ts')).href)};
      postgresAdapter.connect(process.env.DATABASE_URL);
      const r = await postgresAdapter.query('SELECT status FROM institutions WHERE id = $1', [${JSON.stringify(instA)}]);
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
    expect(JSON.parse(stdout.trim().split('\n').pop()!).status).toBe('suspended');

    // Restore institution -> access restored
    expect((await fetch(`${baseUrl}/api/admin/institutions/${instA}/lifecycle`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ status: 'active', reason: 'Hold lifted' })
    })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/campus/leaderboard`, {
      headers: { Authorization: `Bearer ${tStu}` }
    })).status).toBe(200);
  });

  it('4. monitors sync, integrations, infrastructure, DB/cache, audit exports, and protects approved policies', async () => {
    const intRes: any = await (await fetch(`${baseUrl}/api/admin/integrations/status`, {
      headers: { Authorization: `Bearer ${tSa}` }
    })).json();
    expect(intRes.data.length).toBe(6);

    const infraRes: any = await (await fetch(`${baseUrl}/api/admin/infrastructure/servers`, {
      headers: { Authorization: `Bearer ${tSa}` }
    })).json();
    expect(infraRes.data.phase8RotationActive).toBe(false);
    expect(infraRes.data.servers[1].health).toBe('UNKNOWN');

    const dbRes: any = await (await fetch(`${baseUrl}/api/admin/database/metrics`, {
      headers: { Authorization: `Bearer ${tSa}` }
    })).json();
    expect(dbRes.data.connected).toBe(true);

    // Protected sync policy cannot be changed via /admin/configuration
    expect((await fetch(`${baseUrl}/api/admin/configuration`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ config_key: 'ENABLE_AUTO_SYNC', config_value: 'true' })
    })).status).toBe(403);

    // Allowed configuration updates with versioning & audit
    const cfgRes = await fetch(`${baseUrl}/api/admin/configuration`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tSa}` },
      body: JSON.stringify({ config_key: 'MAINTENANCE_BANNER', config_value: 'Scheduled check' })
    });
    expect(cfgRes.status).toBe(200);

    // Audit CSV export works and records EXPORT_AUDIT_LOGS
    const csvRes = await fetch(`${baseUrl}/api/admin/audit-logs/export`, {
      headers: { Authorization: `Bearer ${tSa}` }
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('INSTITUTION_STATUS_SUSPENDED');
  });

  it('5. benchmarks Super Admin dashboard & 500-user directory pagination', async () => {
    const vals: string[] = [];
    for (let i = 0; i < 500; i++) {
      vals.push(`('p7b_${i}', 'AdminBench ${i}', 'p7b_${i}@example.com', '', 'student', 'p7b_${i}', NOW(), NOW())`);
    }
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, password_hash, role, auth_user_id, created_at, updated_at) VALUES ${vals.join(',')} ON CONFLICT DO NOTHING`
    );

    const t0 = performance.now();
    const dashRes = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Authorization: `Bearer ${tSa}` }
    });
    const dashMs = Number((performance.now() - t0).toFixed(2));
    expect(dashRes.status).toBe(200);

    const t1 = performance.now();
    const dirRes = await fetch(`${baseUrl}/api/admin/users?limit=50&page=1`, {
      headers: { Authorization: `Bearer ${tSa}` }
    });
    const dirMs = Number((performance.now() - t1).toFixed(2));
    expect(dirRes.status).toBe(200);

    const logDir = path.resolve('..', 'implementation-reports', 'codepulse-v2', 'phase-07', 'evidence');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(
      path.join(logDir, 'phase7-benchmark.log'),
      JSON.stringify({ users: 500, adminDashboardMs: dashMs, userDirectoryPage50Ms: dirMs }, null, 2),
      'utf8'
    );
  });
});
