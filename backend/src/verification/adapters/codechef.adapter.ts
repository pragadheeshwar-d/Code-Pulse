import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class CodeChefVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'codechef' as const;

  getSettingsUrl(): string {
    return 'https://www.codechef.com/settings';
  }

  getExpectedField(): string {
    return 'Name or Institution';
  }

  getInstructions(token: string, username: string): string {
    return `1. Open your CodeChef settings at https://www.codechef.com/settings\n` +
           `2. Temporarily paste the verification token "${token}" into your "Name" or "Institution" field.\n` +
           `3. Save your changes on CodeChef.\n` +
           `4. Return to CodePulse and click "Verify Ownership". You can safely revert your settings after verification.`;
  }

  async verifyToken(username: string, token: string): Promise<VerificationResult> {
    try {
      const url = `https://www.codechef.com/users/${encodeURIComponent(username)}`;
      const res = await this.fetchWithTimeout(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CodePulseOwnershipVerifier/1.0'
        }
      });

      if (!res.ok) {
        if (res.status === 404) {
          return {
            verified: false,
            platform: this.platform,
            username,
            field_checked: this.getExpectedField(),
            error: `CodeChef user '${username}' not found.`
          };
        }
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `CodeChef responded with HTTP ${res.status}. Please try again.`
        };
      }

      const html = await res.text();
      if (html.includes('Could not find page') || html.includes('Page Not Found')) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `CodeChef user '${username}' not found.`
        };
      }

      // Validate that the profile page belongs to the requested user
      const userPageConfirmed = html.toLowerCase().includes(`/users/${username.toLowerCase()}`) ||
                                html.toLowerCase().includes(username.toLowerCase());
      if (!userPageConfirmed) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `CodeChef profile page for '${username}' could not be verified.`
        };
      }

      // Check user details container, side nav, and profile header
      const userDetailsMatch = html.match(/<section class="user-details"[^>]*>([\s\S]*?)<\/section>/i);
      const sideNavMatch = html.match(/<ul class="side-nav">([\s\S]*?)<\/ul>/i);
      const headerMatch = html.match(/<header[^>]*>([\s\S]*?)<\/header>/gi) || [];

      const userDetailsText = userDetailsMatch ? userDetailsMatch[1] : '';
      const sideNavText = sideNavMatch ? sideNavMatch[1] : '';
      const headersText = headerMatch.join(' ');

      const inUserDetails = this.containsToken(userDetailsText, token);
      const inSideNav = this.containsToken(sideNavText, token);
      const inHeader = this.containsToken(headersText, token);

      if (inUserDetails || inSideNav || inHeader) {
        const foundField = inUserDetails ? 'User Details' : inSideNav ? 'Institution / Sidebar' : 'Profile Header / Name';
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
        details: `Verification token "${token}" was not found in your CodeChef profile. Ensure you added the token to your Name or Institution in CodeChef settings and saved.`
      };
    } catch (err: any) {
      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        error: err.message || 'Network error reaching CodeChef'
      };
    }
  }
}
