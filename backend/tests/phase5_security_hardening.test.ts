import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { sqliteAdapter } from '../src/db/adapter/index.js';
import { getDb } from '../src/db/database.js';
import { JWT_SECRET } from '../src/middleware/auth.middleware.js';
import { BaseCollector } from '../src/collectors/base.collector.js';

class TestCollector extends BaseCollector {
  readonly platform = 'leetcode' as const;
  async validateUsername() { return true; }
  async fetchProfile() { throw new Error('unused'); }
  async callFetch(url: string) {
    return this.fetchWithTimeout(url, {}, 500);
  }
}

describe('Phase 5 Security Hardening Regression', () => {
  let server: ReturnType<ReturnType<typeof createApp>['listen']>;
  let baseUrl = '';
  let tmpDir = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-p5-sec-'));
    process.env.NODE_ENV = 'test';
    process.env.DB_DIALECT = 'sqlite';
    process.env.DATABASE_PATH = path.join(tmpDir, 'sec.sqlite');
    delete process.env.DATABASE_URL;
    delete process.env.DB_DIALECT;
    sqliteAdapter.connect();
    const db = getDb();
    const now = new Date().toISOString();
    for (const [id, role] of [
      ['u_student_p5', 'student'],
      ['u_prof_p5', 'professor'],
      ['u_admin_p5', 'admin'],
      ['u_super_p5', 'super_admin']
    ]) {
      db.prepare(
        `INSERT OR IGNORE INTO users (id, name, email, password_hash, role, created_at, updated_at)
         VALUES (?, ?, ?, 'hash', ?, ?, ?)`
      ).run(id, id, `${id}@example.com`, role, now, now);
    }
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    sqliteAdapter.disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces RBAC on GET /api/admin/metrics and never leaks secrets', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/metrics`);
    expect(unauth.status).toBe(401);

    for (const [uid, expectedStatus] of [
      ['u_student_p5', 403],
      ['u_prof_p5', 403],
      ['u_admin_p5', 403],
      ['u_super_p5', 200]
    ] as const) {
      const token = jwt.sign({ userId: uid, email: `${uid}@example.com` }, JWT_SECRET, { expiresIn: '1h' });
      const res = await fetch(`${baseUrl}/api/admin/metrics`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res.status).toBe(expectedStatus);
      if (expectedStatus === 200) {
        const bodyText = await res.text();
        const parsed = JSON.parse(bodyText);
        expect(parsed.success).toBe(true);
        expect(parsed.data.memoryMb.rss).toBeGreaterThan(0);
        expect(bodyText).not.toContain('DATABASE_URL');
        expect(bodyText).not.toContain('JWT_SECRET');
        expect(bodyText).not.toContain('BETTER_AUTH_SECRET');
      }
    }
  });

  it('blocks unapproved or non-HTTPS collector URLs (SSRF protection) in production mode', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    process.env.NODE_ENV = 'production';
    delete process.env.VITEST;
    try {
      const collector = new TestCollector();
      await expect(collector.callFetch('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(/Blocked non-HTTPS/);
      await expect(collector.callFetch('https://127.0.0.1/api/admin/metrics')).rejects.toThrow(/Blocked unapproved collector destination/);
      await expect(collector.callFetch('https://internal.corp.local/secret')).rejects.toThrow(/Blocked unapproved collector destination/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.VITEST = prevVitest;
    }
  });

  it('rejects oversized JSON request bodies (>1MB) with HTTP 413', async () => {
    const token = jwt.sign({ userId: 'u_student_p5', email: 'u_student_p5@example.com' }, JWT_SECRET, { expiresIn: '1h' });
    const hugeBody = JSON.stringify({ title: 'A'.repeat(1_200_000) });
    const res = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: hugeBody
    });
    expect(res.status).toBe(413);
  });

  it('rejects tampered bearer tokens with HTTP 401', async () => {
    const res = await fetch(`${baseUrl}/api/goals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.tampered.token'
      },
      body: JSON.stringify({ title: 'Test' })
    });
    expect(res.status).toBe(401);
  });
});
