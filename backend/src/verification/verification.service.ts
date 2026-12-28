import { getDb } from '../db/database.js';
import { getCollector } from '../collectors/index.js';
import { extractUsername, getCanonicalProfileUrl } from '../services/platform.service.js';
import { SyncService } from '../services/sync.service.js';
import { syncJobService } from '../services/syncJob.service.js';
import { getVerificationAdapter } from './adapters/index.js';
import {
  VerificationPlatform,
  VerificationChallengeRecord,
  VerificationStartResponse,
  VerificationStatusResponse,
  VerificationConfirmResponse
} from './verification.types.js';
import crypto from 'crypto';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

export class VerificationService {
  private syncService = new SyncService();

  private static getVerificationSecret(): string {
    const secret =
      process.env.VERIFICATION_HMAC_SECRET ||
      process.env.JWT_SECRET ||
      process.env.BETTER_AUTH_SECRET;
    if (!secret) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          '[Security Exception] Missing mandatory VERIFICATION_HMAC_SECRET or JWT_SECRET in production runtime.'
        );
      }
      return 'codepulse_ownership_verification_dev_hmac_secret_2026';
    }
    if (process.env.NODE_ENV === 'production' && secret.length < 32) {
      throw new Error(
        '[Security Exception] VERIFICATION_HMAC_SECRET / JWT_SECRET must be at least 32 characters in production.'
      );
    }
    return secret;
  }

  /**
   * Generates a 128-bit cryptographically secure, human-readable challenge token.
   * Format: CP-XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX (32 uppercase hexadecimal characters)
   */
  static generateToken(): { token: string; hash: string } {
    const raw = crypto.randomBytes(16).toString('hex').toUpperCase();
    const token = `CP-${raw}`;
    const hash = this.hashToken(token);
    return { token, hash };
  }

  /**
   * Hashes a given plain token with HMAC-SHA256 and server-side secret for secure storage.
   */
  static hashToken(token: string): string {
    const secret = this.getVerificationSecret();
    return crypto.createHmac('sha256', secret).update(token.trim().toUpperCase()).digest('hex');
  }

  /**
   * Initiates an ownership verification challenge for an external profile.
   */
  async startVerification(
    userId: string,
    platform: VerificationPlatform,
    usernameOrUrl: string
  ): Promise<VerificationStartResponse> {
    const db = isPostgresEnabled() ? (null as any) : getDb();

    // 1. Validate platform
    const validPlatforms: VerificationPlatform[] = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder'];
    if (!validPlatforms.includes(platform)) {
      throw new Error(`Unsupported platform: '${platform}'. Valid platforms are ${validPlatforms.join(', ')}.`);
    }

    // 2. Extract canonical username
    const trimmedUsername = extractUsername(platform, usernameOrUrl);
    if (!trimmedUsername) {
      throw new Error(`Please provide a valid username or profile URL for ${platform}.`);
    }

    // 3. Confirm profile exists on external platform
    const collector = getCollector(platform);
    const exists = await collector.validateUsername(trimmedUsername);
    if (!exists) {
      throw new Error(`The profile '${trimmedUsername}' does not exist on ${platform}. Please verify spelling or URL.`);
    }

    // 4. Security Rule: Prevent another user from claiming an already verified profile
    const alreadyVerified = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT user_id FROM platform_accounts
           WHERE platform = $1 AND LOWER(username) = LOWER($2) AND is_verified = 1`,
          [platform, trimmedUsername]
        )).rows[0] as { user_id: string } | undefined
      : db.prepare(`
          SELECT user_id FROM platform_accounts 
          WHERE platform = ? AND LOWER(username) = LOWER(?) AND is_verified = 1
        `).get(platform, trimmedUsername) as { user_id: string } | undefined;

    if (alreadyVerified && alreadyVerified.user_id !== userId) {
      throw new Error(`The ${platform} profile '@${trimmedUsername}' is already linked and verified by another CodePulse user.`);
    }

    // 5. Invalidation and Regeneration Cooldown
    const cooldownMs = process.env.NODE_ENV === 'test' ? (process.env.TEST_VERIFICATION_COOLDOWN ? 30000 : 0) : 30000;
    if (cooldownMs > 0) {
      const recent = isPostgresEnabled()
        ? (await postgresAdapter.query(
            `SELECT created_at FROM verification_challenges
             WHERE user_id = $1 AND platform = $2 AND consumed_at IS NULL
             ORDER BY created_at DESC LIMIT 1`,
            [userId, platform]
          )).rows[0] as { created_at: string } | undefined
        : db.prepare(`
            SELECT created_at FROM verification_challenges
            WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
            ORDER BY created_at DESC LIMIT 1
          `).get(userId, platform) as { created_at: string } | undefined;

      if (recent) {
        const elapsed = Date.now() - new Date(recent.created_at).getTime();
        if (elapsed < cooldownMs) {
          const waitSec = Math.ceil((cooldownMs - elapsed) / 1000);
          throw new Error(`Rate limit exceeded: Please wait ${waitSec}s before generating a new verification challenge.`);
        }
      }
    }

    // 6. Generate secure challenge token
    const { token, hash } = VerificationService.generateToken();
    const adapter = getVerificationAdapter(platform);
    const expectedField = adapter.getExpectedField();
    const instructions = adapter.getInstructions(token, trimmedUsername);
    const profileUrl = typeof adapter.getSettingsUrl === 'function'
      ? adapter.getSettingsUrl(trimmedUsername)
      : getCanonicalProfileUrl(platform, trimmedUsername);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString(); // 15 minutes
    const challengeId = crypto.randomUUID();

    // 7. Store challenge securely
    await withAuthoritativeTransaction(
      { operationType: 'custom', entityType: 'verification-challenge', entityId: challengeId, payload: { userId, platform, username: trimmedUsername, action: 'create' }, schemaVersion: 1 },
      async (client) => {
        await client.query(
          `DELETE FROM verification_challenges
           WHERE user_id = $1 AND platform = $2 AND consumed_at IS NULL`,
          [userId, platform]
        );
        await client.query(
          `INSERT INTO verification_challenges (
            id, user_id, platform, username, token, token_hash, token_preview,
            expected_field, instructions, profile_url, expires_at,
            attempts, max_attempts, consumed_at, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, 5, NULL, $12)`,
          [
            challengeId,
            userId,
            platform,
            trimmedUsername,
            token,
            hash,
            token,
            expectedField,
            instructions,
            profileUrl,
            expiresAt,
            now.toISOString()
          ]
        );
      },
      () => {
    db.prepare(`
      DELETE FROM verification_challenges
      WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
    `).run(userId, platform);
    db.prepare(`
      INSERT INTO verification_challenges (
        id, user_id, platform, username, token_hash, token_preview,
        expected_field, instructions, profile_url, expires_at,
        attempts, max_attempts, consumed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, NULL, ?)
    `).run(
      challengeId,
      userId,
      platform,
      trimmedUsername,
      hash,
      token,
      expectedField,
      instructions,
      profileUrl,
      expiresAt,
      now.toISOString()
    );
    });

    return {
      challenge_id: challengeId,
      platform,
      username: trimmedUsername,
      token,
      expected_field: expectedField,
      instructions,
      profile_url: profileUrl,
      expires_at: expiresAt,
      attempts_remaining: 5
    };
  }

  /**
   * Confirms ownership by fetching the external profile and checking for token presence.
   */
  async confirmVerification(
    userId: string,
    platform: VerificationPlatform,
    providedToken?: string
  ): Promise<VerificationConfirmResponse> {
    const db = isPostgresEnabled() ? (null as any) : getDb();

    // 1. Fetch active challenge
    const challenge = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT * FROM verification_challenges
           WHERE user_id = $1 AND platform = $2 AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`,
          [userId, platform]
        )).rows[0] as unknown as VerificationChallengeRecord | undefined
      : db.prepare(`
          SELECT * FROM verification_challenges
          WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
          ORDER BY created_at DESC LIMIT 1
        `).get(userId, platform) as VerificationChallengeRecord | undefined;

    if (!challenge) {
      throw new Error(`No active verification challenge found for ${platform}. Please start verification first.`);
    }

    // 2. Security: Check expiration
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      throw new Error(`Your verification token has expired. Tokens are valid for 15 minutes. Please generate a new challenge.`);
    }

    // 3. Security: Check attempt limits
    if (challenge.attempts >= challenge.max_attempts) {
      throw new Error(`Maximum verification attempts (${challenge.max_attempts}) reached for this token. Please generate a new challenge.`);
    }

    // Increment attempts
    const newAttempts = challenge.attempts + 1;
    await withAuthoritativeTransaction(
      { operationType: 'update', entityType: 'verification-challenge', entityId: challenge.id, payload: { userId, platform, action: 'attempt', attempt: newAttempts }, schemaVersion: 1 },
      async (client) => {
        await client.query(`UPDATE verification_challenges SET attempts = $1 WHERE id = $2`, [newAttempts, challenge.id]);
      },
      () => db.prepare(`
      UPDATE verification_challenges SET attempts = ? WHERE id = ?
    `).run(newAttempts, challenge.id));

    const expectedToken = challenge.token_preview;

    // Optional token validation if provided by client
    if (providedToken) {
      const providedHash = VerificationService.hashToken(providedToken);
      if (providedHash !== challenge.token_hash) {
        throw new Error(`The provided token does not match the active challenge token.`);
      }
    }

    // 4. Run platform-specific adapter verification against live public profile
    const adapter = getVerificationAdapter(platform);
    const verificationResult = await adapter.verifyToken(challenge.username, expectedToken, challenge.created_at);

    if (!verificationResult.verified) {
      const attemptsRemaining = Math.max(0, challenge.max_attempts - newAttempts);
      return {
        success: false,
        verified: false,
        platform,
        username: challenge.username,
        message: verificationResult.details || verificationResult.error || `Verification token "${expectedToken}" was not found on your ${platform} profile.`,
      };
    }

    // 5. Successful verification: Atomic database transaction
    const now = new Date().toISOString();
    let accountId = '';

    await withAuthoritativeTransaction(
      { operationType: 'update', entityType: 'verified-platform-account', entityId: challenge.id, payload: { userId, platform, username: challenge.username, action: 'confirm' }, schemaVersion: 1 },
      async (client) => {
        const conflictRes = await client.query(
          `SELECT user_id FROM platform_accounts
           WHERE platform = $1 AND LOWER(username) = LOWER($2) AND is_verified = 1 AND user_id != $3`,
          [platform, challenge.username, userId]
        );
        if (conflictRes.rows[0]) {
          throw new Error(`The profile '@${challenge.username}' was verified by another user during your challenge window.`);
        }

        await client.query(
          `UPDATE verification_challenges SET consumed_at = $1 WHERE id = $2`,
          [now, challenge.id]
        );

        const existingRes = await client.query(
          `SELECT id FROM platform_accounts WHERE user_id = $1 AND platform = $2`,
          [userId, platform]
        );
        if (existingRes.rows[0]) {
          accountId = existingRes.rows[0].id;
          await client.query(
            `UPDATE platform_accounts
             SET username = $1,
                 profile_url = $2,
                 is_verified = 1,
                 verified_at = $3,
                 connection_status = 'connected',
                 connected = 1,
                 verification_status = 'verified',
                 last_error = NULL,
                 updated_at = $3
             WHERE id = $4`,
            [challenge.username, challenge.profile_url, now, accountId]
          );
        } else {
          accountId = crypto.randomUUID();
          await client.query(
            `INSERT INTO platform_accounts (
              id, user_id, platform, username, profile_url, connection_status,
              connected, is_verified, verification_status, verified_at, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, 'connected', 1, 1, 'verified', $6, $6, $6)`,
            [accountId, userId, platform, challenge.username, challenge.profile_url, now]
          );
        }
      },
      () => {
      // Double-check no other user verified this platform account while challenge was active
      const conflict = db.prepare(`
        SELECT user_id FROM platform_accounts
        WHERE platform = ? AND LOWER(username) = LOWER(?) AND is_verified = 1 AND user_id != ?
      `).get(platform, challenge.username, userId) as { user_id: string } | undefined;

      if (conflict) {
        throw new Error(`The profile '@${challenge.username}' was verified by another user during your challenge window.`);
      }

      // Mark challenge consumed
      db.prepare(`
        UPDATE verification_challenges
        SET consumed_at = ?
        WHERE id = ?
      `).run(now, challenge.id);

      // Check existing platform_accounts record for this user and platform
      const existing = db.prepare(`
        SELECT id FROM platform_accounts WHERE user_id = ? AND platform = ?
      `).get(userId, platform) as { id: string } | undefined;

      if (existing) {
        accountId = existing.id;
        db.prepare(`
          UPDATE platform_accounts
          SET username = ?,
              profile_url = ?,
              is_verified = 1,
              verified_at = ?,
              connection_status = 'connected',
              last_error = NULL,
              updated_at = ?
          WHERE id = ?
        `).run(challenge.username, challenge.profile_url, now, now, accountId);
      } else {
        accountId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO platform_accounts (
            id, user_id, platform, username, profile_url, connection_status,
            is_verified, verified_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'connected', 1, ?, ?, ?)
        `).run(accountId, userId, platform, challenge.username, challenge.profile_url, now, now, now);
      }

    });

    // 6. Enqueue bounded initial synchronization for newly verified account ONLY
    let syncResult: any = null;
    try {
      syncResult = await syncJobService.enqueueSyncJob(userId, {
        requestType: 'initial',
        platform: platform as any
      });
    } catch (syncErr: any) {
      console.warn(`[Verification] Initial sync notice for ${platform}:`, syncErr?.message);
      syncResult = { skipped: true, reason: syncErr?.code || syncErr?.message || 'INITIAL_SYNC_NOT_ELIGIBLE' };
    }

    const updatedAccount = isPostgresEnabled()
      ? (await postgresAdapter.query(`SELECT * FROM platform_accounts WHERE id = $1`, [accountId])).rows[0]
      : db.prepare(`SELECT * FROM platform_accounts WHERE id = ?`).get(accountId);

    return {
      success: true,
      verified: true,
      platform,
      username: challenge.username,
      verified_at: now,
      message: `Successfully verified ownership of ${platform} profile '@${challenge.username}'!`,
      account: updatedAccount,
      syncResult
    };
  }

  /**
   * Retrieves active verification challenge status or account verification state.
   */
  async getVerificationStatus(userId: string, platform: VerificationPlatform): Promise<VerificationStatusResponse> {
    const db = isPostgresEnabled() ? (null as any) : getDb();

    // Check account status
    const account = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT username, is_verified, verified_at, profile_url FROM platform_accounts
           WHERE user_id = $1 AND platform = $2`,
          [userId, platform]
        )).rows[0] as { username: string; is_verified: number; verified_at: string | null; profile_url: string } | undefined
      : db.prepare(`
          SELECT username, is_verified, verified_at, profile_url FROM platform_accounts
          WHERE user_id = ? AND platform = ?
        `).get(userId, platform) as { username: string; is_verified: number; verified_at: string | null; profile_url: string } | undefined;

    // Check active challenge
    const challenge = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT * FROM verification_challenges
           WHERE user_id = $1 AND platform = $2 AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`,
          [userId, platform]
        )).rows[0] as unknown as VerificationChallengeRecord | undefined
      : db.prepare(`
          SELECT * FROM verification_challenges
          WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
          ORDER BY created_at DESC LIMIT 1
        `).get(userId, platform) as VerificationChallengeRecord | undefined;

    const isVerified = Boolean(account && account.is_verified === 1);

    if (challenge && new Date(challenge.expires_at).getTime() > Date.now()) {
      return {
        has_active_challenge: true,
        is_verified: isVerified,
        platform,
        username: challenge.username,
        token_preview: challenge.token_preview,
        expected_field: challenge.expected_field,
        instructions: challenge.instructions,
        profile_url: challenge.profile_url,
        expires_at: challenge.expires_at,
        attempts: challenge.attempts,
        max_attempts: challenge.max_attempts,
        attempts_remaining: Math.max(0, challenge.max_attempts - challenge.attempts)
      };
    }

    return {
      has_active_challenge: false,
      is_verified: isVerified,
      platform,
      username: account?.username,
      profile_url: account?.profile_url
    };
  }

  /**
   * Regenerates a fresh challenge token for a pending profile.
   */
  async resendChallenge(userId: string, platform: VerificationPlatform): Promise<VerificationStartResponse> {
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const challenge = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT username, profile_url FROM verification_challenges
           WHERE user_id = $1 AND platform = $2
           ORDER BY created_at DESC LIMIT 1`,
          [userId, platform]
        )).rows[0] as { username: string; profile_url: string } | undefined
      : db.prepare(`
          SELECT username, profile_url FROM verification_challenges
          WHERE user_id = ? AND platform = ?
          ORDER BY created_at DESC LIMIT 1
        `).get(userId, platform) as { username: string; profile_url: string } | undefined;

    if (!challenge) {
      const account = isPostgresEnabled()
        ? (await postgresAdapter.query(
            `SELECT username FROM platform_accounts WHERE user_id = $1 AND platform = $2`,
            [userId, platform]
          )).rows[0] as { username: string } | undefined
        : db.prepare(`
            SELECT username FROM platform_accounts WHERE user_id = ? AND platform = ?
          `).get(userId, platform) as { username: string } | undefined;

      if (!account) {
        throw new Error(`No pending verification found to resend for ${platform}. Please start a new challenge.`);
      }

      return this.startVerification(userId, platform, account.username);
    }

    return this.startVerification(userId, platform, challenge.username);
  }

  /**
   * Cancels any active challenges for a user's platform.
   */
  async cancelChallenge(userId: string, platform: VerificationPlatform): Promise<boolean> {
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const info = await withAuthoritativeTransaction(
      { operationType: 'delete', entityType: 'verification-challenge', entityId: `${userId}:${platform}`, payload: { userId, platform, action: 'cancel' }, schemaVersion: 1 },
      async (client) => {
        const res = await client.query(
          `DELETE FROM verification_challenges WHERE user_id = $1 AND platform = $2 AND consumed_at IS NULL`,
          [userId, platform]
        );
        return { changes: res.rowCount ?? 0 };
      },
      () => db.prepare(`
      DELETE FROM verification_challenges
      WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
    `).run(userId, platform));
    return info.changes > 0;
  }
}
