import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class LeetCodeVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'leetcode' as const;
  private readonly graphqlEndpoint = 'https://leetcode.com/graphql';

  getSettingsUrl(): string {
    return 'https://leetcode.com/settings/profile/';
  }

  getExpectedField(): string {
    return 'ReadMe';
  }

  getInstructions(token: string, username: string): string {
    return `1. Open your LeetCode profile settings at https://leetcode.com/settings/profile/\n` +
           `2. Paste the verification token "${token}" into your "ReadMe" section (or "Display Name").\n` +
           `3. Save changes on LeetCode.\n` +
           `4. Return to CodePulse and click "Verify Ownership". You can safely remove it from your ReadMe after verification.`;
  }

  async verifyToken(username: string, token: string): Promise<VerificationResult> {
    try {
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

      const res = await this.fetchWithTimeout(this.graphqlEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Referer': 'https://leetcode.com'
        },
        body: JSON.stringify({ query, variables: { username } })
      });

      if (!res.ok) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `LeetCode API responded with HTTP ${res.status}. Please try again shortly.`
        };
      }

      const json: any = await res.json();
      const matchedUser = json?.data?.matchedUser;

      if (!matchedUser || (matchedUser.username && matchedUser.username.toLowerCase() !== username.toLowerCase())) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `LeetCode account '${username}' does not exist or profile username mismatch.`
        };
      }

      const aboutMe = matchedUser.profile?.aboutMe || '';
      const realName = matchedUser.profile?.realName || '';
      const company = matchedUser.profile?.company || '';
      const school = matchedUser.profile?.school || '';

      const matchedInReadMe = this.containsToken(aboutMe, token);
      const matchedInName = this.containsToken(realName, token);
      const matchedInCompany = this.containsToken(company, token);
      const matchedInSchool = this.containsToken(school, token);

      if (matchedInReadMe || matchedInName || matchedInCompany || matchedInSchool) {
        const foundField = matchedInReadMe ? 'ReadMe' : matchedInName ? 'Display Name' : 'Company/School';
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
        details: `Verification token "${token}" was not found in your LeetCode "ReadMe" section. Make sure you pasted it into the ReadMe field at https://leetcode.com/settings/profile/ and saved changes on LeetCode before clicking verify.`
      };
    } catch (err: any) {
      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        error: err.message || 'Network error reaching LeetCode'
      };
    }
  }
}
