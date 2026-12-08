import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class AtCoderVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'atcoder' as const;

  getSettingsUrl(): string {
    return 'https://atcoder.jp/settings';
  }

  getExpectedField(): string {
    return 'Affiliation or practice_1 Submission';
  }

  getInstructions(token: string, _username: string): string {
    return `Option 1 (Affiliation): Open https://atcoder.jp/settings , paste "${token}" into "Affiliation", click "Update", then click "Verify Ownership".\n` +
           `Option 2 (Submission): Open https://atcoder.jp/contests/practice/submit?taskScreenName=practice_1 , paste ONLY "${token}" as the code, click Submit (Compile Error), wait ~30s for Kenkoooo to index it, then click "Verify Ownership".`;
  }

  private async checkKenkooooSubmission(username: string, token: string, challengeCreatedAt?: string): Promise<VerificationResult | null> {
    const createdEpoch = challengeCreatedAt
      ? Math.floor(new Date(challengeCreatedAt).getTime() / 1000)
      : Math.floor(Date.now() / 1000) - 900;

    try {
      const subRes = await this.fetchWithTimeout(
        `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(username)}&from_second=${createdEpoch}`,
        {},
        8000
      );
      if (!subRes.ok) return null;
      const subs: any = await subRes.json();
      if (!Array.isArray(subs)) return null;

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
        return {
          verified: true,
          platform: this.platform,
          username,
          field_checked: 'Kenkoooo practice_1 Verification Submission',
          found_value: token
        };
      }
    } catch {
      // Non-fatal
    }
    return null;
  }

  async verifyToken(username: string, token: string, challengeCreatedAt?: string): Promise<VerificationResult> {
    // 1. Check Kenkoooo practice_1 submission first (works even when atcoder.jp blocks datacenter IPs)
    const submissionMatch = await this.checkKenkooooSubmission(username, token, challengeCreatedAt);
    if (submissionMatch) {
      return submissionMatch;
    }

    // 2. Check AtCoder public profile Affiliation field
    try {
      const url = `https://atcoder.jp/users/${encodeURIComponent(username)}`;
      const res = await this.fetchWithTimeout(url, {
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });

      if (res.status === 404) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `AtCoder user '${username}' was not found.`
        };
      }

      if (res.status === 403) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `AtCoder returned HTTP 403. Please use Option 2: submit ONLY "${token}" to https://atcoder.jp/contests/practice/submit?taskScreenName=practice_1, wait ~30s for Kenkoooo indexing, and click "Verify Ownership".`
        };
      }

      if (!res.ok) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `AtCoder returned HTTP ${res.status}. Please try again shortly.`
        };
      }

      const html = await res.text();

      const usernameRegex = new RegExp(`/users/${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:["'/]|\\b)`, 'i');
      if (!usernameRegex.test(html)) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `AtCoder profile page did not match username '${username}'.`
        };
      }

      const affiliationMatch = html.match(/<th[^>]*>\s*(?:Affiliation|所属)\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
      if (affiliationMatch && this.containsToken(affiliationMatch[1], token)) {
        return {
          verified: true,
          platform: this.platform,
          username,
          field_checked: 'Affiliation',
          found_value: token
        };
      }

      const profileTableMatch = html.match(/<table[^>]*class="[^"]*dl-table[^"]*"[^>]*>([\s\S]*?)<\/table>/i);
      if (profileTableMatch && this.containsToken(profileTableMatch[1], token)) {
        return {
          verified: true,
          platform: this.platform,
          username,
          field_checked: 'Profile Details',
          found_value: token
        };
      }

      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        details: 'Verification code was not found in your AtCoder Affiliation or recent practice_1 submission. Save or submit the code before verifying'
      };
    } catch (err: any) {
      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        error: err.message || 'Network error reaching AtCoder'
      };
    }
  }
}
