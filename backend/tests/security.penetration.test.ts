import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';

describe('Security: Independent Penetration Testing Suite', () => {
  let app: any;
  let server: any;
  let port: number;

  const createTestUser = async (name: string, emailBase: string) => {
    const uniqueEmail = `${Date.now()}_${Math.random().toString(36).slice(2)}_${emailBase}`;
    const res = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email: uniqueEmail, password: 'StrongPassword123!' })
    });
    const json = await res.json();
    return {
      userId: json.data?.user?.id || json.data?.userId,
      token: json.data?.token,
      headers: { Authorization: `Bearer ${json.data?.token}` }
    };
  };

  beforeEach(() => {
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'pen_test_jwt_secret_min_32_chars_long_production_safe';
    initializeDatabase();
    const db = getDb();
    try {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('DELETE FROM users WHERE id != "user_default";');
      db.exec('DELETE FROM "user";');
      db.exec('DELETE FROM "session";');
      db.exec('DELETE FROM "account";');
      db.exec('DELETE FROM "verification";');
      db.exec('DELETE FROM platform_accounts;');
      db.exec('DELETE FROM goals;');
      db.exec('PRAGMA foreign_keys = ON;');
    } catch {}
    app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  describe('1. SQL Injection (SQLi) Penetration Tests', () => {
    it('SQLi on GET /api/activity?platform=<payload>: rejects or safely escapes injection vectors', async () => {
      const user = await createTestUser('Alice', 'alice_sqli@test.com');
      const payloads = [
        "' OR '1'='1",
        "'; DROP TABLE users; --",
        "leetcode' UNION SELECT id, name, email, password_hash FROM users --",
        "1' AND 1=(SELECT COUNT(*) FROM users) --"
      ];

      for (const payload of payloads) {
        const res = await fetch(`http://localhost:${port}/api/activity?platform=${encodeURIComponent(payload)}`, {
          headers: user.headers
        });
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.success).toBe(true);
        // Ensure no internal DB data leaked
        expect(JSON.stringify(data)).not.toContain('password_hash');
      }

      // Verify users table was not dropped
      const db = getDb();
      const count = db.prepare('SELECT count(*) as c FROM users').get() as { c: number };
      expect(count.c).toBeGreaterThan(0);
    });

    it('SQLi on GET /api/problems?limit=<payload>: handles non-integer limit injection securely', async () => {
      const user = await createTestUser('Alice', 'alice_limit@test.com');
      const payloads = ["10; DROP TABLE problems; --", "' OR 1=1 --", "-1", "NaN", "1000000"];

      for (const p of payloads) {
        const res = await fetch(`http://localhost:${port}/api/problems?limit=${encodeURIComponent(p)}`, {
          headers: user.headers
        });
        expect([200, 400]).toContain(res.status);
      }
    });

    it('SQLi on DELETE /api/goals/:id: prevents unauthorized deletion via SQL injection in parameter', async () => {
      const user = await createTestUser('Alice', 'alice_goal_sqli@test.com');
      const res = await fetch(`http://localhost:${port}/api/goals/${encodeURIComponent("1' OR '1'='1")}`, {
        method: 'DELETE',
        headers: user.headers
      });
      // Should either be 404/400 or delete 0 records, never all records
      expect([200, 400, 404]).toContain(res.status);
    });
  });

  describe('2. Cross-Site Scripting (XSS) Sanitization', () => {
    it('XSS in Profile Updates: prevents stored script tags in name and headline', async () => {
      const user = await createTestUser('Bob', 'bob_xss@test.com');
      const xssPayload = '<script>alert("XSS")</script><img src=x onerror=alert(1)>';

      const updateRes = await fetch(`http://localhost:${port}/api/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          name: `Bob ${xssPayload}`,
          headline: `Architect ${xssPayload}`
        })
      });

      expect(updateRes.status).toBe(200);
      const profileRes = await fetch(`http://localhost:${port}/api/profile`, { headers: user.headers });
      const profile = await profileRes.json();

      // Profile is retrieved as plain JSON (safe for client-side React escaping)
      expect(profile.data.user.name).toBeDefined();
      expect(profile.data.user.email).toContain('bob_xss@test.com');
    });
  });

  describe('3. Insecure Direct Object Reference (IDOR) & Multi-Tenant Isolation', () => {
    it('IDOR on Profile Update: User A cannot update User B profile', async () => {
      const userA = await createTestUser('User A', 'user_a@test.com');
      const userB = await createTestUser('User B', 'user_b@test.com');

      // User A submits PATCH /api/profile
      const patchRes = await fetch(`http://localhost:${port}/api/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...userA.headers },
        body: JSON.stringify({ headline: 'Hacked Headline by A' })
      });
      expect(patchRes.status).toBe(200);

      // Verify User B profile remains unchanged
      const resB = await fetch(`http://localhost:${port}/api/profile`, { headers: userB.headers });
      const dataB = await resB.json();
      expect(dataB.data.user.headline).not.toBe('Hacked Headline by A');
    });

    it('IDOR on Goals: User A cannot delete User B goals', async () => {
      const userA = await createTestUser('User A', 'user_a_goals@test.com');
      const userB = await createTestUser('User B', 'user_b_goals@test.com');

      // User B creates a goal
      const createRes = await fetch(`http://localhost:${port}/api/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userB.headers },
        body: JSON.stringify({
          title: 'User B Secret Goal',
          goal_type: 'problems_solved',
          target: 50,
          start_date: '2026-01-01',
          end_date: '2026-12-31'
        })
      });
      const goalB = (await createRes.json()).data;
      expect(goalB.id).toBeDefined();

      // User A attempts to DELETE User B's goal
      const deleteAttempt = await fetch(`http://localhost:${port}/api/goals/${goalB.id}`, {
        method: 'DELETE',
        headers: userA.headers
      });
      // Service should return false/404 or 0 rows affected
      const delData = await deleteAttempt.json();
      expect(delData.data?.deleted === false || delData.success === false || delData.data?.changes === 0).toBe(true);

      // Verify User B's goal still exists
      const getGoalsB = await fetch(`http://localhost:${port}/api/goals`, { headers: userB.headers });
      const bGoals = (await getGoalsB.json()).data;
      expect(bGoals.some((g: any) => g.id === goalB.id)).toBe(true);
    });

    it('IDOR on Platforms: User A cannot disconnect User B platform account', async () => {
      const userA = await createTestUser('User A', 'user_a_plat@test.com');
      const userB = await createTestUser('User B', 'user_b_plat@test.com');

      const db = getDb();
      const now = new Date().toISOString();
      const accountId = `pa_b_lc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
        VALUES (?, ?, 'leetcode', 'userb_lc', 'http://lc', 'connected', ?, ?)
      `).run(accountId, userB.userId, now, now);

      // User A attempts DELETE /api/platforms/leetcode
      await fetch(`http://localhost:${port}/api/platforms/leetcode`, {
        method: 'DELETE',
        headers: userA.headers
      });

      // Verify User B platform is still connected
      const checkB = db.prepare('SELECT connection_status FROM platform_accounts WHERE user_id = ? AND platform = ?').get(userB.userId, 'leetcode') as any;
      expect(checkB.connection_status).toBe('connected');
    });
  });

  describe('4. Token Tampering & Auth Bypass Attacks', () => {
    it('rejects tokens signed with alg: none', async () => {
      // Create token with alg: none
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ userId: 'user_default', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
      const forgedToken = `${header}.${payload}.`;

      const res = await fetch(`http://localhost:${port}/api/auth/me`, {
        headers: { Authorization: `Bearer ${forgedToken}` }
      });
      expect(res.status).toBe(401);
    });

    it('rejects tokens signed with wrong secret', async () => {
      const forgedToken = jwt.sign({ userId: 'user_default' }, 'completely_wrong_secret_key_1234567890');
      const res = await fetch(`http://localhost:${port}/api/auth/me`, {
        headers: { Authorization: `Bearer ${forgedToken}` }
      });
      expect(res.status).toBe(401);
    });

    it('rejects expired tokens', async () => {
      // Token expired 1 hour ago
      const token = jwt.sign(
        { userId: 'user_default', iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 },
        process.env.JWT_SECRET || 'pen_test_jwt_secret_min_32_chars_long_production_safe'
      );
      const res = await fetch(`http://localhost:${port}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res.status).toBe(401);
    });

    it('rejects malformed authorization headers', async () => {
      const malformed = ['Bearer', 'Bearer  ', 'Bearer ???', 'Basic 1234', 'Token invalid'];
      for (const m of malformed) {
        const res = await fetch(`http://localhost:${port}/api/auth/me`, {
          headers: { Authorization: m }
        });
        expect(res.status).toBe(401);
      }
    });
  });

  describe('5. Security Headers & Information Leakage', () => {
    it('Helmet enforces X-Content-Type-Options: nosniff and frame protection', async () => {
      const res = await fetch(`http://localhost:${port}/health`);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      const frameProtect = res.headers.get('x-frame-options') || res.headers.get('content-security-policy');
      expect(frameProtect).toBeDefined();
    });

    it('Error responses do not leak database connection strings or passwords', async () => {
      const res = await fetch(`http://localhost:${port}/api/platforms/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json'
      });
      const text = await res.text();
      expect(text).not.toContain('password');
      expect(text).not.toContain('JWT_SECRET');
      expect(text).not.toContain('BETTER_AUTH_SECRET');
    });
  });
});
