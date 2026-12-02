import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class AtCoderVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'atcoder' as const;

  getSettingsUrl(): string {
    return 'https://atcoder.jp/settings';
  }

  getExpectedField(): string {
    return 'Affiliation';
  }

  getInstructions(token: string, _username: string): string {
    return `1. Open AtCoder Settings at https://atcoder.jp/settings\n` +
           `2. Paste the verification token "${token}" into your "Affiliation" field.\n` +
           `3. Click "Update" on AtCoder.\n` +
           `4. Return to CodePulse and click "Verify Ownership". You can safely revert your Affiliation after verification.`;
  }

  async verifyToken(username: string, token: string): Promise<VerificationResult> {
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

      // Confirm page corresponds to the target username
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

      // Extract Affiliation row (English or Japanese) or dl-table profile block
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

      // Check full profile dl-table in case user placed token in another supported profile field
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
        details: `Verification token "${token}" was not found in your AtCoder "Affiliation" field. Ensure you clicked "Update" on AtCoder Settings before verifying.`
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
