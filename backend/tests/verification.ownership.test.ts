import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import { VerificationService } from '../src/verification/verification.service.js';
import * as adapterModule from '../src/verification/adapters/index.js';
import * as collectorModule from '../src/collectors/index.js';

describe('Profile Ownership Verification Security Suite', () => {
  let app: any;
  let server: any;
  let port: number;

  const createSession = async (customName = 'Dev User', emailPrefix = 'dev') => {
    const uniqueEmail = `${emailPrefix}_${Date.now()}_${Math.random().toString(36).slice(2)}@example.com`;
    const response = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: customName,
        email: uniqueEmail,
        password: 'secure-password-123'
      })
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    return {
      headers: { Authorization: `Bearer ${body.data.token}` },
      userId: body.data.user.id,
      email: uniqueEmail
    };
  };

  const setupCollectorMock = () => {
    vi.spyOn(collectorModule, 'getCollector').mockImplementation((platform: any) => ({
      platform,
      validateUsername: vi.fn().mockImplementation(async (username: string) => {
        if (username.includes('non_existent')) return false;
        return true;
      }),
      fetchProfile: vi.fn().mockResolvedValue({
        platform,
        username: 'test_user',
        total_solved: 10,
        easy_solved: 5,
        medium_solved: 3,
        hard_solved: 2,
        rating: 1500,
        rank: 100,
        current_streak: 2,
        longest_streak: 5,
        total_submissions: 25,
        active_days: 10,
        recent_problems: [],
        contests: [],
        activity: []
      })
    } as any));
  };

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'verification_test_secret_32_characters_minimum_security';
    initializeDatabase();
    setupCollectorMock();
    app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterEach(() => {
    if (server) {
      server.close();
    }
    vi.restoreAllMocks();
  });

  afterAll(() => {
    closeDb();
  });

  describe('1. Challenge Generation & Token Cryptography', () => {
    it('generates a 128-bit cryptographically secure token matching CP-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX format', () => {
      const { token, hash } = VerificationService.generateToken();
      expect(token).toMatch(/^CP-[A-F0-9]{32}$/);
      expect(hash).toHaveLength(64); // SHA-256 HMAC
      expect(VerificationService.hashToken(token)).toBe(hash);
    });

    it('starts an ownership verification challenge with 15-minute expiration and instructions', async () => {
      const user = await createSession('Alice', 'alice_chal');

      const res = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          platform: 'leetcode',
          username: 'tourist'
        })
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.token).toMatch(/^CP-[A-F0-9]{32}$/);
      expect(body.data.platform).toBe('leetcode');
      expect(body.data.expected_field).toContain('ReadMe');
      expect(body.data.instructions).toContain(body.data.token);
      expect(body.data.attempts_remaining).toBe(5);

      const expiresAt = new Date(body.data.expires_at).getTime();
      const now = Date.now();
      expect(expiresAt - now).toBeGreaterThan(14 * 60 * 1000);
      expect(expiresAt - now).toBeLessThanOrEqual(15 * 60 * 1000 + 2000);

      // Verify token_hash is stored in DB, not plaintext in token_hash column
      const db = getDb();
      const challenge = db.prepare('SELECT * FROM verification_challenges WHERE user_id = ?').get(user.userId) as any;
      expect(challenge).toBeDefined();
      expect(challenge.token_hash).toBe(VerificationService.hashToken(body.data.token));
      expect(challenge.consumed_at).toBeNull();
    });

    it('rejects unsupported platform with 400', async () => {
      const user = await createSession();
      const res = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          platform: 'hackerrank_fake',
          username: 'alice'
        })
      });
      expect(res.status).toBe(400);
    });

    it('rejects non-existent username with 400 error', async () => {
      const user = await createSession();
      const res = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          platform: 'leetcode',
          username: 'definitely_non_existent_user_99999999_xyz'
        })
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('does not exist');
    });

    it('invalidates previous active challenge when starting a new challenge for the same platform', async () => {
      const user = await createSession();
      const db = getDb();

      // Start challenge 1
      await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });

      const count1 = db.prepare('SELECT count(*) as c FROM verification_challenges WHERE user_id = ? AND platform = ?').get(user.userId, 'codeforces') as any;
      expect(count1.c).toBe(1);

      // Start challenge 2
      const res2 = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(res2.status).toBe(200);

      // Should replace the old challenge, remaining at 1 active challenge
      const count2 = db.prepare('SELECT count(*) as c FROM verification_challenges WHERE user_id = ? AND platform = ?').get(user.userId, 'codeforces') as any;
      expect(count2.c).toBe(1);
    });
  });

  describe('2. Platform-Specific Verification Confirmation & Linking', () => {
    it('verifies LeetCode ownership when adapter confirms token match on profile', async () => {
      const user = await createSession('Bob', 'bob_lc');

      // Start challenge
      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);
      const startBody = await startRes.json();
      const token = startBody.data.token;

      // Mock adapter verifyToken to return verified
      const mockAdapter = {
        platform: 'leetcode' as const,
        getExpectedField: () => 'About Me / Summary or Name',
        getInstructions: () => 'instructions',
        verifyToken: vi.fn().mockResolvedValue({
          verified: true,
          platform: 'leetcode',
          username: 'tourist',
          field_checked: 'About Me',
          found_value: token
        })
      };
      vi.spyOn(adapterModule, 'getVerificationAdapter').mockReturnValue(mockAdapter as any);

      // Confirm verification
      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(200);
      const confirmBody = await confirmRes.json();
      expect(confirmBody.success).toBe(true);
      expect(confirmBody.data.verified).toBe(true);
      expect(confirmBody.data.username).toBe('tourist');

      // Verify DB state
      const db = getDb();
      const account = db.prepare('SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?').get(user.userId, 'leetcode') as any;
      expect(account).toBeDefined();
      expect(account.is_verified).toBe(1);
      expect(account.verified_at).toBeDefined();

      const challenge = db.prepare('SELECT * FROM verification_challenges WHERE user_id = ? AND platform = ?').get(user.userId, 'leetcode') as any;
      expect(challenge.consumed_at).not.toBeNull();
    });

    it('fails confirmation when token is missing from the external profile', async () => {
      const user = await createSession();

      // Start challenge
      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);

      // Mock adapter verifyToken to return failure (token not found)
      const mockAdapter = {
        platform: 'codeforces' as const,
        getExpectedField: () => 'First Name or Organization',
        getInstructions: () => 'instructions',
        verifyToken: vi.fn().mockResolvedValue({
          verified: false,
          platform: 'codeforces',
          username: 'tourist',
          field_checked: 'First Name or Organization',
          details: 'Verification token was not found on your profile.'
        })
      };
      vi.spyOn(adapterModule, 'getVerificationAdapter').mockReturnValue(mockAdapter as any);

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces' })
      });

      expect(confirmRes.status).toBe(400);
      const confirmBody = await confirmRes.json();
      expect(confirmBody.success).toBe(false);
      expect(confirmBody.error).toContain('not found');

      // Ensure platform account is NOT created / NOT verified
      const db = getDb();
      const account = db.prepare('SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?').get(user.userId, 'codeforces') as any;
      expect(account).toBeUndefined();
    });

    it('rejects expired verification tokens', async () => {
      const user = await createSession();
      const db = getDb();

      // Create expired challenge directly in DB
      const past = new Date(Date.now() - 20 * 60 * 1000).toISOString();
      const { token, hash } = VerificationService.generateToken();

      db.prepare(`
        INSERT INTO verification_challenges (
          id, user_id, platform, username, token_hash, token_preview,
          expected_field, instructions, profile_url, expires_at,
          attempts, max_attempts, consumed_at, created_at
        ) VALUES ('chal_expired', ?, 'leetcode', 'tourist', ?, ?, 'About Me', 'ins', 'url', ?, 0, 5, NULL, ?)
      `).run(user.userId, hash, token, past, past);

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.error).toContain('expired');
    });

    it('prevents replay attacks: rejects confirmation on already-consumed tokens', async () => {
      const user = await createSession();
      const db = getDb();

      const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { token, hash } = VerificationService.generateToken();

      // Challenge already consumed
      db.prepare(`
        INSERT INTO verification_challenges (
          id, user_id, platform, username, token_hash, token_preview,
          expected_field, instructions, profile_url, expires_at,
          attempts, max_attempts, consumed_at, created_at
        ) VALUES ('chal_consumed', ?, 'leetcode', 'tourist', ?, ?, 'About Me', 'ins', 'url', ?, 1, 5, ?, ?)
      `).run(user.userId, hash, token, future, new Date().toISOString(), new Date().toISOString());

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.error).toContain('No active verification challenge found');
    });

    it('locks challenge after exceeding maximum allowed attempts (rate limiting)', async () => {
      const user = await createSession();
      const db = getDb();

      const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { token, hash } = VerificationService.generateToken();

      // Max attempts (5) already reached
      db.prepare(`
        INSERT INTO verification_challenges (
          id, user_id, platform, username, token_hash, token_preview,
          expected_field, instructions, profile_url, expires_at,
          attempts, max_attempts, consumed_at, created_at
        ) VALUES ('chal_locked', ?, 'leetcode', 'tourist', ?, ?, 'About Me', 'ins', 'url', ?, 5, 5, NULL, ?)
      `).run(user.userId, hash, token, future, new Date().toISOString());

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.error).toContain('Maximum verification attempts');
    });
  });

  describe('3. Account Ownership & Multi-Tenant Security Rules', () => {
    it('prevents User A from verifying or consuming User B challenge', async () => {
      const userA = await createSession('User A', 'user_a_owner');
      const userB = await createSession('User B', 'user_b_owner');

      // User B starts a challenge
      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userB.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);
      const startBody = await startRes.json();
      const token = startBody.data.token;

      // User A attempts to confirm using User B's token
      const res = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userA.headers },
        body: JSON.stringify({ platform: 'codeforces', token })
      });

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('No active verification challenge found');
    });

    it('prevents User A from linking an external account already verified by User B', async () => {
      const userA = await createSession('User A', 'user_a_clm');
      const userB = await createSession('User B', 'user_b_clm');
      const db = getDb();
      const now = new Date().toISOString();

      // User B has already verified codeforces tourist
      db.prepare(`
        INSERT INTO platform_accounts (
          id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at
        ) VALUES ('pa_b_cf', ?, 'codeforces', 'tourist', 'https://codeforces.com/profile/tourist', 'connected', 1, ?, ?, ?)
      `).run(userB.userId, now, now, now);

      // User A attempts to start verification for tourist on codeforces
      const res = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userA.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('already linked and verified by another CodePulse user');
    });

    it('prevents direct POST /api/platforms/connect bypass without ownership verification', async () => {
      const user = await createSession('Hacker', 'hacker_bypass');

      const res = await fetch(`http://localhost:${port}/api/platforms/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          platform: 'leetcode',
          username: 'tourist'
        })
      });

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('Profile ownership verification is required');
    });

    it('strictly blocks profile synchronization on unverified profiles', async () => {
      const user = await createSession('Attacker', 'attacker_sync');
      const db = getDb();
      const now = new Date().toISOString();

      // Inject unverified platform account
      db.prepare(`
        INSERT INTO platform_accounts (
          id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at
        ) VALUES ('pa_unverified', ?, 'codeforces', 'tourist', 'https://codeforces.com/profile/tourist', 'connected', 0, NULL, ?, ?)
      `).run(user.userId, now, now);

      // Attempt sync for codeforces
      const res = await fetch(`http://localhost:${port}/api/sync/codeforces`, {
        method: 'POST',
        headers: user.headers
      });

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('is not verified');
    });

    it('disconnecting platform invalidates pending verification challenges', async () => {
      const user = await createSession('DiscUser', 'disc_user');
      const db = getDb();

      // Start challenge
      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);

      const before = db.prepare('SELECT count(*) as c FROM verification_challenges WHERE user_id = ?').get(user.userId) as any;
      expect(before.c).toBe(1);

      // Disconnect
      await fetch(`http://localhost:${port}/api/platforms/codeforces`, {
        method: 'DELETE',
        headers: user.headers
      });

      const after = db.prepare('SELECT count(*) as c FROM verification_challenges WHERE user_id = ?').get(user.userId) as any;
      expect(after.c).toBe(0);
    });

    it('GET /api/profiles/verification/status returns active challenge details', async () => {
      const user = await createSession('StatusUser', 'status_user');

      // Start challenge
      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);
      const startBody = await startRes.json();

      const statusRes = await fetch(`http://localhost:${port}/api/profiles/verification/status?platform=codeforces`, {
        headers: user.headers
      });

      expect(statusRes.status).toBe(200);
      const statusBody = await statusRes.json();
      expect(statusBody.data.has_active_challenge).toBe(true);
      expect(statusBody.data.is_verified).toBe(false);
      expect(statusBody.data.token_preview).toBe(startBody.data.token);
      expect(statusBody.data.attempts_remaining).toBe(5);
    });
  });

  describe('4. Hardening & Vulnerability Resistance Suite', () => {
    it('token guessing: locks challenge after 5 incorrect attempts and decrements remaining counter', async () => {
      const user = await createSession('BruteForce', 'brute_force_usr');

      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
      });
      expect(startRes.status).toBe(200);

      // Attempt 5 incorrect tokens
      for (let i = 1; i <= 5; i++) {
        const fakeToken = `CP-WRONG${i}00000000000000000000000`;
        const res = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...user.headers },
          body: JSON.stringify({ platform: 'leetcode', token: fakeToken })
        });
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error).toContain('does not match the active challenge token');
      }

      // 6th attempt must be locked
      const res6 = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode' })
      });
      expect(res6.status).toBe(400);
      const body6 = await res6.json();
      expect(body6.error).toContain('Maximum verification attempts (5) reached');
    });

    it('challenge regeneration abuse: invalidates older challenge so old token cannot be verified', async () => {
      const user = await createSession('RegenUser', 'regen_user');
      const db = getDb();

      // Start Challenge 1
      const res1 = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(res1.status).toBe(200);
      const body1 = await res1.json();
      const token1 = body1.data.token;

      // Start Challenge 2 (regenerate)
      const res2 = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      expect(res2.status).toBe(200);
      const body2 = await res2.json();
      const token2 = body2.data.token;

      expect(token1).not.toBe(token2);

      // Old token 1 must not be active anymore
      const oldCheck = db.prepare('SELECT * FROM verification_challenges WHERE token_preview = ?').get(token1) as any;
      expect(oldCheck).toBeUndefined();

      // Attempting to confirm with old token 1 fails
      const confirmOld = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', token: token1 })
      });
      expect(confirmOld.status).toBe(400);
      const oldBody = await confirmOld.json();
      expect(oldBody.error).toContain('does not match the active challenge token');
    });

    it('enforces regeneration cooldown when enabled', async () => {
      process.env.TEST_VERIFICATION_COOLDOWN = '1';
      try {
        const user = await createSession('CooldownUser', 'cooldown_user');

        const res1 = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...user.headers },
          body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
        });
        expect(res1.status).toBe(200);

        // Immediate subsequent call must trigger cooldown rate limit
        const res2 = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...user.headers },
          body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
        });
        expect(res2.status).toBe(400);
        const body2 = await res2.json();
        expect(body2.error).toContain('Rate limit exceeded: Please wait');
      } finally {
        delete process.env.TEST_VERIFICATION_COOLDOWN;
      }
    });

    it('cross-user challenge access: prevents User A from canceling User B challenge', async () => {
      const userA = await createSession('UserA', 'user_a_canc');
      const userB = await createSession('UserB', 'user_b_canc');
      const db = getDb();

      // User B creates challenge
      await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userB.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });

      // User A attempts to cancel challenge on codeforces
      const cancelRes = await fetch(`http://localhost:${port}/api/profiles/verification/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...userA.headers },
        body: JSON.stringify({ platform: 'codeforces' })
      });
      expect(cancelRes.status).toBe(200);
      const cancelBody = await cancelRes.json();
      expect(cancelBody.data.cancelled).toBe(false);

      // User B challenge must remain active and intact
      const chalB = db.prepare('SELECT * FROM verification_challenges WHERE user_id = ? AND consumed_at IS NULL').get(userB.userId) as any;
      expect(chalB).toBeDefined();
      expect(chalB.platform).toBe('codeforces');
    });

    it('modified frontend requests: rejects client attempts to inject is_verified flag directly', async () => {
      const user = await createSession('TamperUser', 'tamper_usr');

      const res = await fetch(`http://localhost:${port}/api/platforms/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({
          platform: 'leetcode',
          username: 'tourist',
          is_verified: true,
          is_verified_override: 1
        })
      });

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('Profile ownership verification is required');

      // Database must not have this user account marked as verified
      const db = getDb();
      const account = db.prepare('SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?').get(user.userId, 'leetcode');
      expect(account).toBeUndefined();
    });

    it('handles platform API timeout gracefully without false verification', async () => {
      const user = await createSession('TimeoutUser', 'timeout_usr');

      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
      });
      const startBody = await startRes.json();
      const token = startBody.data.token;

      // Mock adapter to simulate timeout AbortError
      const mockAdapter = {
        platform: 'leetcode' as const,
        getExpectedField: () => 'ReadMe',
        getInstructions: () => 'ins',
        verifyToken: vi.fn().mockRejectedValue(new Error('Timeout: leetcode did not respond within 8000ms.'))
      };
      const adaptersModule = await import('../src/verification/adapters/index.js');
      vi.spyOn(adaptersModule, 'getVerificationAdapter').mockReturnValue(mockAdapter as any);

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('Timeout');

      // Platform account must NOT be verified
      const db = getDb();
      const account = db.prepare('SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?').get(user.userId, 'leetcode') as any;
      expect(account?.is_verified).not.toBe(1);
    });

    it('handles malformed external profile response gracefully', async () => {
      const user = await createSession('MalformedUser', 'malformed_usr');

      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', username: 'tourist' })
      });
      const startBody = await startRes.json();
      const token = startBody.data.token;

      const mockAdapter = {
        platform: 'leetcode' as const,
        getExpectedField: () => 'ReadMe',
        getInstructions: () => 'ins',
        verifyToken: vi.fn().mockResolvedValue({
          verified: false,
          platform: 'leetcode',
          username: 'tourist',
          field_checked: 'ReadMe',
          error: 'External platform returned malformed payload.'
        })
      };
      const adaptersModule = await import('../src/verification/adapters/index.js');
      vi.spyOn(adaptersModule, 'getVerificationAdapter').mockReturnValue(mockAdapter as any);

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'leetcode', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain('malformed payload');
    });

    it('rejects verification if external adapter reports username mismatch', async () => {
      const user = await createSession('MismatchUser', 'mismatch_usr');

      const startRes = await fetch(`http://localhost:${port}/api/profiles/verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', username: 'tourist' })
      });
      const startBody = await startRes.json();
      const token = startBody.data.token;

      const mockAdapter = {
        platform: 'codeforces' as const,
        getExpectedField: () => 'First Name or Organization',
        getInstructions: () => 'ins',
        verifyToken: vi.fn().mockResolvedValue({
          verified: false,
          platform: 'codeforces',
          username: 'tourist',
          field_checked: 'First Name or Organization',
          error: "Codeforces returned handle 'imposter', expected 'tourist'."
        })
      };
      const adaptersModule = await import('../src/verification/adapters/index.js');
      vi.spyOn(adaptersModule, 'getVerificationAdapter').mockReturnValue(mockAdapter as any);

      const confirmRes = await fetch(`http://localhost:${port}/api/profiles/verification/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...user.headers },
        body: JSON.stringify({ platform: 'codeforces', token })
      });

      expect(confirmRes.status).toBe(400);
      const body = await confirmRes.json();
      expect(body.success).toBe(false);
      expect(body.error).toContain("expected 'tourist'");
    });
  });
});
