import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';

describe('Portal RBAC & Admin/Super-Admin API Suite', () => {
  const origEnv = { ...process.env };
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';
  let pool: Pool;
  let server: any;
  let baseUrl = '';

  const studentToken = 'tok_rbac_student';
  const profToken = 'tok_rbac_prof';
  const superToken = 'tok_rbac_super';

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(tmpdir(), 'codepulse-rbac-'));
    const port = 16400 + Math.floor(Math.random() * 100);
    pg = new EmbeddedPostgres({
      databaseDir: path.join(dataDir, 'pgdata'),
      user: 'postgres',
      password: 'pg_rbac_password',
      port,
      persistent: false
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('codepulse_rbac');

    const dbUrl = `postgres://postgres:pg_rbac_password@127.0.0.1:${port}/codepulse_rbac`;
    process.env.DATABASE_URL = dbUrl;
    process.env.DB_DIALECT = 'postgres';
    process.env.DEPLOYMENT_MODE = 'active-active';
    process.env.NODE_ROLE = 'active';
    process.env.ENABLE_AUTO_SYNC = 'false';

    postgresAdapter.connect(dbUrl);
    await postgresAdapter.runMigrations();
    pool = postgresAdapter.getPool();

    const now = new Date().toISOString();
    const exp = new Date(Date.now() + 3600_000).toISOString();
    const seed = [
      { id: 'u_rbac_stu', email: 'stu@rbac.dev', role: 'student', tok: studentToken, sid: 's_stu' },
      { id: 'u_rbac_prof', email: 'prof@rbac.dev', role: 'professor', tok: profToken, sid: 's_prof' },
      { id: 'u_rbac_sup', email: 'sup@rbac.dev', role: 'super_admin', tok: superToken, sid: 's_sup' }
    ];
    for (const u of seed) {
      await pool.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "twoFactorEnabled", "createdAt", "updatedAt") VALUES ($1, $2, $3, TRUE, $4, $5, $5)`,
        [u.id, u.role, u.email, u.role === 'super_admin', now]
      );
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, created_at, updated_at) VALUES ($1, $2, $3, '', $4, $5, $5)`,
        [u.id, u.role, u.email, u.role, now]
      );
      await pool.query(
        `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId") VALUES ($1, $2, $3, $4, $4, $5)`,
        [u.sid, exp, u.tok, now, u.id]
      );
      if (u.role === 'super_admin') {
        await pool.query(
          `INSERT INTO session_mfa_assurance (session_id, user_id, mfa_verified_at, reauthenticated_at, created_at, updated_at)
           VALUES ($1, $2, NOW(), NOW(), NOW(), NOW())`,
          [u.sid, u.id]
        );
      }
    }

    server = createApp().listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}`;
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
  }, 30_000);

  it('enforces 401 unauthenticated, 403 student->admin/superadmin, and 403 admin->superadmin', async () => {
    const unauth = await fetch(`${baseUrl}/api/professor/overview`);
    expect(unauth.status).toBe(401);

    const stuProf = await fetch(`${baseUrl}/api/professor/overview`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    expect(stuProf.status).toBe(403);

    const stuAdmin = await fetch(`${baseUrl}/api/admin/institutions`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    expect(stuAdmin.status).toBe(403);

    const profAdmin = await fetch(`${baseUrl}/api/admin/institutions`, {
      headers: { Authorization: `Bearer ${profToken}` }
    });
    expect(profAdmin.status).toBe(403);
  });

  it('allows super_admin to manage institutions, roles, audit logs, and system health, and allows professor to manage batches', async () => {
    const superHeaders = { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' };
    const profHeaders = { Authorization: `Bearer ${profToken}`, 'Content-Type': 'application/json' };

    // Super Admin creates institution
    const createInst = await fetch(`${baseUrl}/api/admin/institutions`, {
      method: 'POST',
      headers: superHeaders,
      body: JSON.stringify({ name: 'CodePulse University', code: 'CPU1', city: 'Chennai' })
    });
    expect(createInst.status).toBe(201);
    const instBody = await createInst.json() as any;
    const instId = instBody.data.id;

    // Super Admin generates join code & assigns professor
    const joinRes = await fetch(`${baseUrl}/api/admin/institutions/${instId}/join-code`, {
      method: 'POST',
      headers: superHeaders,
      body: JSON.stringify({ expires_in_days: 7 })
    });
    expect(joinRes.status).toBe(200);

    const assignProf = await fetch(`${baseUrl}/api/admin/institutions/${instId}/professors`, {
      method: 'POST',
      headers: superHeaders,
      body: JSON.stringify({ user_id: 'u_rbac_prof', department: 'CSE' })
    });
    expect(assignProf.status).toBe(200);

    // Super Admin lists users with pagination + checks audit logs + system health
    const usersRes = await fetch(`${baseUrl}/api/admin/users?page=1&limit=10`, { headers: superHeaders });
    expect(usersRes.status).toBe(200);
    const usersBody = await usersRes.json() as any;
    expect(usersBody.data.total).toBeGreaterThanOrEqual(3);

    const logsRes = await fetch(`${baseUrl}/api/admin/audit-logs`, { headers: superHeaders });
    expect(logsRes.status).toBe(200);
    const logsBody = await logsRes.json() as any;
    expect(logsBody.data.length).toBeGreaterThanOrEqual(3);

    const healthRes = await fetch(`${baseUrl}/api/admin/system-health`, { headers: superHeaders });
    expect(healthRes.status).toBe(200);

    // Professor creates batch and views overview + students
    const batchRes = await fetch(`${baseUrl}/api/professor/batches`, {
      method: 'POST',
      headers: profHeaders,
      body: JSON.stringify({ name: '2026-CSE-A', department: 'CSE', academic_year: '2026' })
    });
    expect(batchRes.status).toBe(201);

    const ovRes = await fetch(`${baseUrl}/api/professor/overview`, { headers: profHeaders });
    expect(ovRes.status).toBe(200);
  });
});
