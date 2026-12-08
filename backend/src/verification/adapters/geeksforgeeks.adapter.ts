import { BaseVerificationAdapter } from './base.adapter.js';
import { VerificationResult } from '../verification.types.js';

export class GeeksforGeeksVerificationAdapter extends BaseVerificationAdapter {
  readonly platform = 'geeksforgeeks' as const;

  getSettingsUrl(username: string): string {
    return `https://www.geeksforgeeks.org/user/${encodeURIComponent(username)}/`;
  }

  getExpectedField(): string {
    return 'Institute / Organization or Bio';
  }

  getInstructions(token: string, username: string): string {
    return `1. Open your GeeksforGeeks profile at https://www.geeksforgeeks.org/profile/edit and scroll to your education/organization details.\n` +
           `2. Temporarily paste the verification token "${token}" into your "Institute / Organization" or "Bio" field (do not use Name, which only allows letters).\n` +
           `3. Save your changes on GeeksforGeeks.\n` +
           `4. Return to CodePulse and click "Verify Ownership". You can safely revert your details after verification.`;
  }

  async verifyToken(username: string, token: string): Promise<VerificationResult> {
    try {
      const url = `https://www.geeksforgeeks.org/profile/${encodeURIComponent(username)}`;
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
            error: `GeeksforGeeks user '${username}' not found.`
          };
        }
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `GeeksforGeeks returned HTTP ${res.status}. Please try again.`
        };
      }

      const html = await res.text();
      const isNotFound = /undefined\s+\|\s+GeeksforGeeks Profile/i.test(html) || html.includes('Page Not Found');
      if (isNotFound && !html.includes('total_problems_solved')) {
        return {
          verified: false,
          platform: this.platform,
          username,
          field_checked: this.getExpectedField(),
          error: `GeeksforGeeks user '${username}' not found.`
        };
      }

      // Check Next.js streamed JSON payload across the entire HTML (mentor/profile blocks may appear before total_problems_solved)
      const unescapedHtml = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const fieldPatterns: Array<{ label: string; regex: RegExp }> = [
        { label: 'Bio', regex: /"bio"\s*:\s*"([^"]*)"/gi },
        { label: 'Institute', regex: /"institute(?:_name)?"\s*:\s*"([^"]*)"/gi },
        { label: 'Organization', regex: /"organization(?:_name)?"\s*:\s*"([^"]*)"/gi },
        { label: 'Headline', regex: /"headline"\s*:\s*"([^"]*)"/gi },
        { label: 'Full Name', regex: /"name"\s*:\s*"([^"]*)"/gi },
      ];

      for (const { label, regex } of fieldPatterns) {
        for (const match of unescapedHtml.matchAll(regex)) {
          if (this.containsToken(match[1], token)) {
            return {
              verified: true,
              platform: this.platform,
              username,
              field_checked: label,
              found_value: token
            };
          }
        }
      }

      // Fallback: check profile card containers or full profile HTML
      if (this.containsToken(html, token) || this.containsToken(unescapedHtml, token)) {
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
        details: `Verification token "${token}" was not found in your GeeksforGeeks profile. Make sure you saved your changes with the token in your Institute / Organization or Bio field.`
      };
    } catch (err: any) {
      return {
        verified: false,
        platform: this.platform,
        username,
        field_checked: this.getExpectedField(),
        error: err.message || 'Network error reaching GeeksforGeeks'
      };
    }
  }
}
