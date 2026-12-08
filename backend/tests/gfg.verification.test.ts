import { describe, it, expect } from 'vitest';
import { GeeksforGeeksCollector } from '../src/collectors/geeksforgeeks.collector.js';
import { GeeksforGeeksVerificationAdapter } from '../src/verification/adapters/geeksforgeeks.adapter.js';

describe('GFG Collector: Real Submission & Contest History Verification', () => {
  const collector = new GeeksforGeeksCollector();

  it('rejects non-existent usernames accurately with validateUsername', async () => {
    const invalidHandle = `invalid_gfg_${Date.now()}_nobody`;
    const isValid = await collector.validateUsername(invalidHandle);
    expect(isValid).toBe(false);
  }, 15000);

  it('throws descriptive error when fetchProfile is called on invalid handle', async () => {
    const invalidHandle = `invalid_gfg_${Date.now()}_nobody`;
    await expect(collector.fetchProfile(invalidHandle)).rejects.toThrow(/not found|failed/i);
  }, 15000);

  it('cleanly parses authentic Next.js payload without synthetic multipliers', async () => {
    // Authentic sample HTML containing GFG's Next.js streaming JSON structure
    const sampleHtml = `
      <!DOCTYPE html>
      <html>
      <body>
      <script>
      self.__next_f.push([1,"{\\"name\\":\\"Sandhya Kushwaha\\",\\"score\\":425,\\"monthly_score\\":120,\\"total_problems_solved\\":180,\\"institute_rank\\":\\"12\\",\\"pod_solved_longest_streak\\":45,\\"pod_solved_current_streak\\":7,\\"pod_correct_submissions_count\\":210,\\"school\\":{\\"count\\":10},\\"basic\\":{\\"count\\":20},\\"easy\\":{\\"count\\":50},\\"medium\\":{\\"count\\":80},\\"hard\\":{\\"count\\":20}}"]);
      </script>
      </body>
      </html>
    `;

    // Mock fetch for this unit test
    const origFetch = (collector as any).fetchWithTimeout;
    (collector as any).fetchWithTimeout = async () => ({
      ok: true,
      text: async () => sampleHtml
    });

    try {
      const data = await collector.fetchProfile('test_user');
      expect(data.platform).toBe('geeksforgeeks');
      expect(data.total_solved).toBe(180);
      expect(data.rating).toBe(425); // coding score
      expect(data.rank).toBe(12);
      expect(data.current_streak).toBe(7);
      expect(data.longest_streak).toBe(45);
      expect(data.total_submissions).toBe(210);

      // Verify authentic difficulty counts (10+20+50 = 80 easy, 80 medium, 20 hard)
      expect(data.easy_solved).toBe(80);
      expect(data.medium_solved).toBe(80);
      expect(data.hard_solved).toBe(20);

      // Verify zero mock: no fake difficulty multipliers or fabricated topics
      expect(data.easy_solved + data.medium_solved + data.hard_solved).toBe(180);

      // Strict verification: GFG has no public daily calendar or contest history API
      // Collector MUST return empty arrays rather than fabricated dates
      expect(data.contests).toEqual([]);
      expect(data.activities).toEqual([]);
    } finally {
      (collector as any).fetchWithTimeout = origFetch;
    }
  });

  it('handles zero-state profiles without inventing placeholder data', async () => {
    const zeroStateHtml = `
      <!DOCTYPE html>
      <html>
      <body>
      <script>
      self.__next_f.push([1,"{\\"name\\":\\"Newbie\\",\\"score\\":0,\\"monthly_score\\":0,\\"total_problems_solved\\":0,\\"institute_rank\\":\\"\\",\\"pod_solved_longest_streak\\":0,\\"pod_solved_current_streak\\":0,\\"pod_correct_submissions_count\\":0}"]);
      </script>
      </body>
      </html>
    `;

    const origFetch = (collector as any).fetchWithTimeout;
    (collector as any).fetchWithTimeout = async () => ({
      ok: true,
      text: async () => zeroStateHtml
    });

    try {
      const data = await collector.fetchProfile('newbie_user');
      expect(data.total_solved).toBe(0);
      expect(data.easy_solved).toBe(0);
      expect(data.medium_solved).toBe(0);
      expect(data.hard_solved).toBe(0);
      expect(data.current_streak).toBe(0);
      expect(data.longest_streak).toBe(0);
      expect(data.topics).toEqual({});
      expect(data.contests).toEqual([]);
      expect(data.activities).toEqual([]);
    } finally {
      (collector as any).fetchWithTimeout = origFetch;
    }
  });
});

describe('GFG Verification Adapter: Ownership Token Detection', () => {
  const adapter = new GeeksforGeeksVerificationAdapter();

  it('detects verification token in Next.js streamed bio field before total_problems_solved', async () => {
    const token = 'CP-906D546190B58DC10A7EF4C7FAE59746';
    const padding = 'x'.repeat(4000);
    const sampleHtml = `
      <!DOCTYPE html>
      <html>
      <body>
      <script>self.__next_f.push([1,"a:[\\"$\",\\"$L2d\\",null,{\\"mentor\\":{\\"handle\\":\\"pragadhees06\\",\\"name\\":\\"Pragadheeshwar D\\",\\"bio\\":\\"${token}\\",\\"headline\\":\\"IT Student\\"}}]\\n"])</script>
      <div>${padding}</div>
      <script>self.__next_f.push([1,"{\\"total_problems_solved\\":42,\\"score\\":120}"])</script>
      </body>
      </html>
    `;

    const origFetch = (adapter as any).fetchWithTimeout;
    (adapter as any).fetchWithTimeout = async () => ({
      ok: true,
      status: 200,
      text: async () => sampleHtml
    });

    try {
      const result = await adapter.verifyToken('pragadhees06', token);
      expect(result.verified).toBe(true);
      expect(result.field_checked).toBe('Bio');
    } finally {
      (adapter as any).fetchWithTimeout = origFetch;
    }
  });

  it('returns verified: false when token is absent from profile', async () => {
    const token = 'CP-00000000000000000000000000000000';
    const sampleHtml = `
      <!DOCTYPE html>
      <html>
      <body>
      <script>self.__next_f.push([1,"{\\"mentor\\":{\\"handle\\":\\"pragadhees06\\",\\"bio\\":\\"Competitive programmer\\"}}"])</script>
      <script>self.__next_f.push([1,"{\\"total_problems_solved\\":42}"])</script>
      </body>
      </html>
    `;

    const origFetch = (adapter as any).fetchWithTimeout;
    (adapter as any).fetchWithTimeout = async () => ({
      ok: true,
      status: 200,
      text: async () => sampleHtml
    });

    try {
      const result = await adapter.verifyToken('pragadhees06', token);
      expect(result.verified).toBe(false);
      expect(result.details).toContain('Institute / Organization or Bio');
    } finally {
      (adapter as any).fetchWithTimeout = origFetch;
    }
  });
});
