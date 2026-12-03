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

      // Check Next.js streamed JSON payload
      let parsedName = '';
      let parsedInstitute = '';
      let parsedOrg = '';

      const solvedIdx = html.indexOf('total_problems_solved');
      if (solvedIdx !== -1) {
        const start = html.lastIndexOf('{', solvedIdx);
        const snippet = html.slice(start, start + 3000).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        const nameMatch = snippet.match(/"name":\s*"([^"]+)"/);
        const instMatch = snippet.match(/"institute_name":\s*"([^"]+)"/);
        const orgMatch = snippet.match(/"organization_name":\s*"([^"]+)"/);

        if (nameMatch) parsedName = nameMatch[1];
        if (instMatch) parsedInstitute = instMatch[1];
        if (orgMatch) parsedOrg = orgMatch[1];
      }

      // Check profile header & user details card containers
      const profileCardMatch = html.match(/<div[^>]*class="[^"]*profile_card[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
                               html.match(/<div[^>]*class="[^"]*basic_details[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ||
                               html.match(/<div[^>]*class="[^"]*profile_content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const profileCardText = profileCardMatch ? profileCardMatch[1] : '';

      const inName = this.containsToken(parsedName, token);
      const inInstitute = this.containsToken(parsedInstitute, token);
      const inOrg = this.containsToken(parsedOrg, token);
      const inCard = this.containsToken(profileCardText, token);

      if (inName || inInstitute || inOrg || inCard) {
        const foundField = inName ? 'Full Name' : inInstitute ? 'Institute' : inOrg ? 'Organization' : 'Profile Details';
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
        details: `Verification token "${token}" was not found in your GeeksforGeeks profile. Make sure you saved your changes with the token in your Full Name or Institute field.`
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
