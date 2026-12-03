import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class CodeforcesVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'codeforces' as const;

  getSettingsUrl(): string {
    return 'https://codeforces.com/settings/social';
  }

  getExpectedField(): string {
    return 'First Name or Organization';
  }

  getInstructions(token: string, username: string): string {
    return `1. Open Codeforces Settings at https://codeforces.com/settings/social\n` +
           `2. Paste the verification token "${token}" into your "First Name" or "Organization" field.\n` +
           `3. Click "Save changes" on Codeforces.\n` +
           `4. Return to CodePulse and click "Verify Ownership". You can revert your settings after verification.`;
  }

  async verifyToken(username: string, token: string): Promise<VerificationResult> {
    try {
      const url = `https://codeforces.com/api/user.info?handles=${encodeURIComponent(username)}&_t=${Date.now()}`;
      const res = await this.fetchWithTimeout(url, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });

      if (!res.ok) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `Codeforces API returned HTTP ${res.status}. Please try again shortly.`
        };
      }

      const json: any = await res.json();
      if (json.status !== 'OK' || !Array.isArray(json.result) || json.result.length === 0) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `Codeforces handle '${username}' was not found.`
        };
      }

      const user = json.result[0];
      if (!user.handle || user.handle.toLowerCase() !== username.toLowerCase()) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `Codeforces returned handle '${user.handle || 'unknown'}', expected '${username}'.`
        };
      }
      const firstName = user.firstName || '';
      const lastName = user.lastName || '';
      const organization = user.organization || '';
      const city = user.city || '';

      const matchedInFirst = this.containsToken(firstName, token);
      const matchedInLast = this.containsToken(lastName, token);
      const matchedInOrg = this.containsToken(organization, token);
      const matchedInCity = this.containsToken(city, token);

      if (matchedInFirst || matchedInLast || matchedInOrg || matchedInCity) {
        const foundField = matchedInFirst ? 'First Name' : matchedInOrg ? 'Organization' : matchedInLast ? 'Last Name' : 'City';
        return {
          verified: true,
          platform: this.platform,
          username,
          field_checked: foundField,
          found_value: token
        };
      }

      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        details: `Verification token "${token}" was not found in your Codeforces "First Name" or "Organization" field. Ensure you clicked "Save changes" on Codeforces before verifying.`
      };
    } catch (err: any) {
      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        error: err.message || 'Network error reaching Codeforces'
      };
    }
  }
}
