import { D1Database } from '@cloudflare/workers-types';
import { PlatformType } from '../types';
import { extractUsername, getCanonicalProfileUrl } from './platform';
import { SyncService } from './sync';
import { getCollector } from '../collectors/index';

export interface VerificationChallengeData {
  challenge_id: string;
  platform: PlatformType;
  username: string;
  token: string;
  expected_field: string;
  instructions: string;
  profile_url: string;
  expires_at: string;
  attempts_remaining: number;
}

export interface VerificationStatusData {
  has_active_challenge: boolean;
  is_verified: boolean;
  platform: PlatformType;
  username?: string | null;
  profile_url?: string | null;
  token_preview?: string;
  expected_field?: string;
  instructions?: string;
  expires_at?: string;
  attempts?: number;
  max_attempts?: number;
  attempts_remaining?: number;
}

export class VerificationService {
  constructor(private db: D1Database, private secret: string = 'codepulse_ownership_verification_default_hmac_secret_2026') {}

  private static generatePlainToken(): string {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `CP-${hex}`;
  }

  private async hashToken(token: string): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(this.secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(token.trim().toUpperCase()));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  private getExpectedField(platform: PlatformType): string {
    switch (platform) {
      case 'leetcode': return 'ReadMe';
      case 'codechef': return 'Name or Institution';
      case 'codeforces': return 'First Name or Organization';
      case 'geeksforgeeks': return 'Full Name or Institute';
      case 'atcoder': return 'Affiliation';
      default: return 'Bio or Name';
    }
  }

  private getInstructions(platform: PlatformType, token: string, username: string): string {
    switch (platform) {
      case 'leetcode':
        return `1. Open your LeetCode profile settings at https://leetcode.com/settings/profile/\n` +
               `2. Paste the verification token "${token}" into your "ReadMe" section (or "Display Name").\n` +
               `3. Save changes on LeetCode.\n` +
               `4. Return to CodePulse and click "Verify Ownership". You can safely remove it from your ReadMe after verification.`;
      case 'codechef':
        return `1. Open your CodeChef settings at https://www.codechef.com/settings\n` +
               `2. Temporarily paste the verification token "${token}" into your "Name" or "Institution" field.\n` +
               `3. Save your changes on CodeChef.\n` +
               `4. Return to CodePulse and click "Verify Ownership". You can safely revert your settings after verification.`;
      case 'codeforces':
        return `1. Open Codeforces Settings at https://codeforces.com/settings/social\n` +
               `2. Paste the verification token "${token}" into your "First Name" or "Organization" field.\n` +
               `3. Click "Save changes" on Codeforces.\n` +
               `4. Return to CodePulse and click "Verify Ownership". You can revert your settings after verification.`;
      case 'geeksforgeeks':
        return `1. Open your GeeksforGeeks profile at https://www.geeksforgeeks.org/user/${encodeURIComponent(username)}/ and edit your details.\n` +
               `2. Temporarily paste the verification token "${token}" into your "Full Name" or "Institute / Organization" field.\n` +
               `3. Save your changes on GeeksforGeeks.\n` +
               `4. Return to CodePulse and click "Verify Ownership". You can safely revert your details after verification.`;
      case 'atcoder':
        return `1. Open AtCoder Settings at https://atcoder.jp/settings\n` +
               `2. Paste the verification token "${token}" into your "Affiliation" field.\n` +
               `3. Click "Update" on AtCoder.\n` +
               `4. Return to CodePulse and click "Verify Ownership". You can safely revert your Affiliation after verification.`;
      default:
        return `Add "${token}" to your profile bio, save, and return to verify.`;
    }
  }

  private containsToken(text: string, token: string): boolean {
    if (!text) return false;
    const cleanToken = token.trim().toUpperCase();
    const cleanText = text.toUpperCase();
    return cleanText.includes(cleanToken);
  }

  async verifyAgainstLivePlatform(
    platform: PlatformType,
    username: string,
    token: string,
    challengeCreatedAt?: string
  ): Promise<{ verified: boolean; message?: string; field?: string; transientError?: boolean }> {
    try {
      if (platform === 'leetcode') {
        const query = `
          query getProfileForVerification($username: String!) {
            matchedUser(username: $username) {
              username
              profile {
                aboutMe
                realName
                company
                school
              }
            }
          }
        `;
        const res = await fetch('https://leetcode.com/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Referer': 'https://leetcode.com' },
          body: JSON.stringify({ query, variables: { username } })
        });
        if (!res.ok) return { verified: false, message: `LeetCode API returned HTTP ${res.status}. Please try again.` };
        const json: any = await res.json();
        const matchedUser = json?.data?.matchedUser;
        if (!matchedUser || (matchedUser.username && matchedUser.username.toLowerCase() !== username.toLowerCase())) {
          return { verified: false, message: `LeetCode profile '${username}' was not found or username mismatch.` };
        }
        const aboutMe = matchedUser.profile?.aboutMe || '';
        const realName = matchedUser.profile?.realName || '';
        const company = matchedUser.profile?.company || '';
        const school = matchedUser.profile?.school || '';
        if (this.containsToken(aboutMe, token) || this.containsToken(realName, token) || this.containsToken(company, token) || this.containsToken(school, token)) {
          return { verified: true, field: this.containsToken(aboutMe, token) ? 'ReadMe' : 'Display Name' };
        }
        return {
          verified: false,
          message: `Verification token "${token}" was not found in your LeetCode "ReadMe" section. Make sure you saved changes on LeetCode before verifying.`
        };
      }

      if (platform === 'codechef') {
        const url = `https://www.codechef.com/users/${encodeURIComponent(username)}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CodePulseOwnershipVerifier/1.0' }
        });
        if (!res.ok) return { verified: false, message: `CodeChef responded with HTTP ${res.status}. Please try again.` };
        const html = await res.text();
        if (html.includes('Could not find page') || html.includes('Page Not Found')) {
          return { verified: false, message: `CodeChef user '${username}' not found.` };
        }
        if (this.containsToken(html, token)) {
          return { verified: true, field: 'Profile / Details' };
        }
        return {
          verified: false,
          message: `Verification token "${token}" was not found in your CodeChef profile.`
        };
      }

      if (platform === 'codeforces') {
        const url = `https://codeforces.com/api/user.info?handles=${encodeURIComponent(username)}`;
        const res = await fetch(url);
        if (!res.ok) return { verified: false, message: `Codeforces API returned HTTP ${res.status}.` };
        const json: any = await res.json();
        if (json.status !== 'OK' || !Array.isArray(json.result) || json.result.length === 0) {
          return { verified: false, message: `Codeforces handle '${username}' was not found.` };
        }
        const u = json.result[0];
        const firstName = u.firstName || '';
        const lastName = u.lastName || '';
        const organization = u.organization || '';
        if (this.containsToken(firstName, token) || this.containsToken(lastName, token) || this.containsToken(organization, token)) {
          return { verified: true, field: 'First Name or Organization' };
        }
        return {
          verified: false,
          message: `Verification token "${token}" was not found in your Codeforces profile fields.`
        };
      }

      if (platform === 'geeksforgeeks') {
        const url = `https://www.geeksforgeeks.org/profile/${encodeURIComponent(username)}`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CodePulseOwnershipVerifier/1.0' }
        });
        if (!res.ok) return { verified: false, message: `GeeksforGeeks returned HTTP ${res.status}.` };
        const html = await res.text();
        if (this.containsToken(html, token)) {
          return { verified: true, field: 'Full Name or Institute' };
        }
        return {
          verified: false,
          message: `Verification token "${token}" was not found in your GeeksforGeeks profile.`
        };
      }

      if (platform === 'atcoder') {
        const url = `https://atcoder.jp/users/${encodeURIComponent(username)}`;
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        });
        if (res.status === 404) return { verified: false, message: `AtCoder user '${username}' was not found.` };
        if (res.status === 403) {
          // Fallback: check Kenkoooo submissions API for a post-challenge CE submission on practice_1 with the token
          const createdEpoch = challengeCreatedAt
            ? Math.floor(new Date(challengeCreatedAt).getTime() / 1000)
            : Math.floor(Date.now() / 1000) - 900;
          try {
            const subRes = await fetch(
              `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(username)}&from_second=${createdEpoch}`
            );
            if (subRes.ok) {
              const subs: any = await subRes.json();
              if (Array.isArray(subs)) {
                const matched = subs.find((s: any) =>
                  s &&
                  typeof s.user_id === 'string' &&
                  s.user_id.toLowerCase() === username.toLowerCase() &&
                  s.problem_id === 'practice_1' &&
                  s.result === 'CE' &&
                  typeof s.epoch_second === 'number' &&
                  s.epoch_second >= createdEpoch &&
                  typeof s.length === 'number' &&
                  s.length >= token.length &&
                  s.length <= token.length + 2
                );
                if (matched) {
                  return { verified: true, field: 'Kenkoooo practice_1 Verification Submission' };
                }
              }
            }
          } catch {
            // Fall through to helpful instructions
          }

          return {
            verified: false,
            transientError: true,
            message: `AtCoder blocked the profile check from Cloudflare Workers (HTTP 403). Alternative: Open https://atcoder.jp/contests/practice/submit?taskScreenName=practice_1 , paste ONLY your token ("${token}") as the code, click Submit (Compile Error), wait ~30s for Kenkoooo to index it, and click "Verify Ownership" again.`
          };
        }
        if (!res.ok) return { verified: false, transientError: true, message: `AtCoder returned HTTP ${res.status}.` };
        const html = await res.text();
        const affiliationMatch = html.match(/<th[^>]*>\s*(?:Affiliation|所属)\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
        if (affiliationMatch && this.containsToken(affiliationMatch[1], token)) {
          return { verified: true, field: 'Affiliation' };
        }
        const profileTableMatch = html.match(/<table[^>]*class="[^"]*dl-table[^"]*"[^>]*>([\s\S]*?)<\/table>/i);
        if (profileTableMatch && this.containsToken(profileTableMatch[1], token)) {
          return { verified: true, field: 'Profile Details' };
        }
        return {
          verified: false,
          message: `Verification token "${token}" was not found in your AtCoder Affiliation field.`
        };
      }

      return { verified: false, message: `Platform ${platform} is not supported for verification.` };
    } catch (err: any) {
      return { verified: false, message: `Network error verifying profile: ${err.message}` };
    }
  }

  async startVerification(userId: string, platform: PlatformType, usernameOrUrl: string): Promise<VerificationChallengeData> {
    const trimmedUsername = extractUsername(platform, usernameOrUrl);
    if (!trimmedUsername) {
      throw new Error(`Please provide a valid username or profile URL for ${platform}.`);
    }

    const collector = getCollector(platform);
    const exists = await collector.validateUsername(trimmedUsername);
    if (!exists) {
      throw new Error(`The profile '${trimmedUsername}' does not exist on ${platform}. Please verify spelling or URL.`);
    }

    const alreadyVerified = await this.db.prepare(`
      SELECT user_id FROM platform_accounts 
      WHERE platform = ? AND LOWER(username) = LOWER(?) AND is_verified = 1
    `).bind(platform, trimmedUsername).first<{ user_id: string }>();

    if (alreadyVerified && alreadyVerified.user_id !== userId) {
      throw new Error(`The ${platform} profile '@${trimmedUsername}' is already linked and verified by another CodePulse user.`);
    }

    // Invalidate existing challenges for this user and platform
    await this.db.prepare(`
      DELETE FROM verification_challenges WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
    `).bind(userId, platform).run();

    const token = VerificationService.generatePlainToken();
    const hash = await this.hashToken(token);
    const expectedField = this.getExpectedField(platform);
    const instructions = this.getInstructions(platform, token, trimmedUsername);
    const profileUrl = getCanonicalProfileUrl(platform, trimmedUsername);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const challengeId = crypto.randomUUID();

    await this.db.prepare(`
      INSERT INTO verification_challenges (
        id, user_id, platform, username, token_hash, token_preview,
        expected_field, instructions, profile_url, expires_at,
        attempts, max_attempts, consumed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, NULL, datetime('now'))
    `).bind(
      challengeId, userId, platform, trimmedUsername, hash, token,
      expectedField, instructions, profileUrl, expiresAt
    ).run();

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

  async confirmVerification(userId: string, platform: PlatformType, providedToken?: string) {
    const challenge = await this.db.prepare(`
      SELECT * FROM verification_challenges
      WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
      ORDER BY created_at DESC LIMIT 1
    `).bind(userId, platform).first<any>();

    if (!challenge) {
      throw new Error(`No active verification challenge found for ${platform}. Please start verification first.`);
    }

    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      throw new Error(`Your verification token has expired. Tokens are valid for 15 minutes. Please generate a new challenge.`);
    }

    if (challenge.attempts >= challenge.max_attempts) {
      throw new Error(`Maximum verification attempts (${challenge.max_attempts}) reached for this token. Please generate a new challenge.`);
    }

    const newAttempts = challenge.attempts + 1;
    await this.db.prepare(`
      UPDATE verification_challenges SET attempts = ? WHERE id = ?
    `).bind(newAttempts, challenge.id).run();

    const expectedToken = challenge.token_preview;
    if (providedToken) {
      const providedHash = await this.hashToken(providedToken);
      if (providedHash !== challenge.token_hash) {
        throw new Error(`The provided token does not match the active challenge token.`);
      }
    }

    const verificationResult = await this.verifyAgainstLivePlatform(platform, challenge.username, expectedToken, challenge.created_at);

    if (!verificationResult.verified) {
      if (verificationResult.transientError) {
        // Do not burn user verification attempts on upstream 403/5xx blocks
        await this.db.prepare(`
          UPDATE verification_challenges SET attempts = ? WHERE id = ?
        `).bind(challenge.attempts, challenge.id).run();
      }
      return {
        success: false,
        verified: false,
        platform,
        username: challenge.username,
        message: verificationResult.message || `Verification token "${expectedToken}" was not found on your ${platform} profile.`
      };
    }

    const now = new Date().toISOString();
    const conflict = await this.db.prepare(`
      SELECT user_id FROM platform_accounts
      WHERE platform = ? AND LOWER(username) = LOWER(?) AND is_verified = 1 AND user_id != ?
    `).bind(platform, challenge.username, userId).first<{ user_id: string }>();

    if (conflict) {
      throw new Error(`The profile '@${challenge.username}' was verified by another user during your challenge window.`);
    }

    await this.db.prepare(`
      UPDATE verification_challenges SET consumed_at = ? WHERE id = ?
    `).bind(now, challenge.id).run();

    const existing = await this.db.prepare(`
      SELECT id FROM platform_accounts WHERE user_id = ? AND platform = ?
    `).bind(userId, platform).first<{ id: string }>();

    let accountId = '';
    if (existing) {
      accountId = existing.id;
      await this.db.prepare(`
        UPDATE platform_accounts
        SET username = ?, profile_url = ?, is_verified = 1, verified_at = ?,
            connection_status = 'connected', last_error = NULL, updated_at = ?
        WHERE id = ?
      `).bind(challenge.username, challenge.profile_url, now, now, accountId).run();
    } else {
      accountId = crypto.randomUUID();
      await this.db.prepare(`
        INSERT INTO platform_accounts (
          id, user_id, platform, username, profile_url, connection_status,
          is_verified, verified_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'connected', 1, ?, ?, ?)
      `).bind(accountId, userId, platform, challenge.username, challenge.profile_url, now, now, now).run();
    }

    const syncService = new SyncService(this.db);
    let syncResult: any = null;
    try {
      syncResult = await syncService.syncPlatform(userId, platform);
    } catch {}

    const updatedAccount = await this.db.prepare(`
      SELECT * FROM platform_accounts WHERE id = ?
    `).bind(accountId).first();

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

  async getVerificationStatus(userId: string, platform: PlatformType): Promise<VerificationStatusData> {
    const account = await this.db.prepare(`
      SELECT username, is_verified, verified_at, profile_url FROM platform_accounts
      WHERE user_id = ? AND platform = ?
    `).bind(userId, platform).first<any>();

    const challenge = await this.db.prepare(`
      SELECT * FROM verification_challenges
      WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
      ORDER BY created_at DESC LIMIT 1
    `).bind(userId, platform).first<any>();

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
      username: account?.username || null,
      profile_url: account?.profile_url || null
    };
  }

  async resendChallenge(userId: string, platform: PlatformType) {
    const challenge = await this.db.prepare(`
      SELECT username FROM verification_challenges WHERE user_id = ? AND platform = ? ORDER BY created_at DESC LIMIT 1
    `).bind(userId, platform).first<{ username: string }>();

    if (challenge) {
      return this.startVerification(userId, platform, challenge.username);
    }

    const account = await this.db.prepare(`
      SELECT username FROM platform_accounts WHERE user_id = ? AND platform = ?
    `).bind(userId, platform).first<{ username: string }>();

    if (!account) {
      throw new Error(`No pending verification found to resend for ${platform}. Please start a new challenge.`);
    }

    return this.startVerification(userId, platform, account.username);
  }

  async cancelChallenge(userId: string, platform: PlatformType): Promise<boolean> {
    const res = await this.db.prepare(`
      DELETE FROM verification_challenges WHERE user_id = ? AND platform = ? AND consumed_at IS NULL
    `).bind(userId, platform).run();
    return res.success;
  }
}
