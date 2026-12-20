import { BaseCollector } from './base.collector.js';
import { NormalizedProfileData, NormalizedProblem, NormalizedActivity } from '../types/index.js';

export class GeeksforGeeksCollector extends BaseCollector {
  readonly platform = 'geeksforgeeks' as const;

  async validateUsername(username: string): Promise<boolean> {
    try {
      const res = await this.fetchWithTimeout(`https://www.geeksforgeeks.org/profile/${encodeURIComponent(username)}`);
      if (!res.ok) return false;
      const text = await res.text();
      const isNotFound = /undefined\s+\|\s+GeeksforGeeks Profile/i.test(text) || text.includes('Page Not Found');
      if (isNotFound) return false;
      return text.includes('total_problems_solved') || text.includes('score') || text.includes('GeeksforGeeks Profile');
    } catch {
      return false;
    }
  }

  async fetchProfile(username: string): Promise<NormalizedProfileData> {
    const url = `https://www.geeksforgeeks.org/profile/${encodeURIComponent(username)}`;
    const res = await this.fetchWithTimeout(url);

    if (!res.ok) {
      throw new Error(`GeeksforGeeks profile request failed: HTTP ${res.status}`);
    }

    const html = await res.text();
    const isNotFound = /undefined\s+\|\s+GeeksforGeeks Profile/i.test(html) || html.includes('Page Not Found');
    if (isNotFound && !html.includes('total_problems_solved')) {
      throw new Error(`GeeksforGeeks user '${username}' not found.`);
    }

    let totalSolved = 0;
    let score: number | null = null;
    let instituteRank: number | null = null;
    let currentStreak = 0;
    let longestStreak = 0;
    let totalSubmissions = 0;

    let easySolved = 0;
    let mediumSolved = 0;
    let hardSolved = 0;
    let unescaped = '';

    // Look for JSON payload in Next.js streaming scripts
    const solvedIdx = html.indexOf('total_problems_solved');
    if (solvedIdx !== -1) {
      try {
        const start = html.lastIndexOf('{', solvedIdx);
        const snippet = html.slice(start, start + 3000);
        unescaped = snippet.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

        const solvedMatch = unescaped.match(/"total_problems_solved":\s*"?(\d+)"?/);
        if (solvedMatch) totalSolved = parseInt(solvedMatch[1], 10);

        const scoreMatch = unescaped.match(/"score":\s*"?(\d+)"?/);
        if (scoreMatch) score = parseInt(scoreMatch[1], 10);

        const rankMatch = unescaped.match(/"institute_rank":\s*"?(\d+)"?/);
        if (rankMatch) instituteRank = parseInt(rankMatch[1], 10);

        const curStreakMatch = unescaped.match(/"pod_solved_current_streak":\s*"?(\d+)"?/);
        if (curStreakMatch) currentStreak = parseInt(curStreakMatch[1], 10);

        const longStreakMatch = unescaped.match(/"pod_solved_longest_streak":\s*"?(\d+)"?/);
        if (longStreakMatch) longestStreak = parseInt(longStreakMatch[1], 10);

        const subMatch = unescaped.match(/"pod_correct_submissions_count":\s*"?(\d+)"?/);
        if (subMatch) totalSubmissions = parseInt(subMatch[1], 10);

        // Attempt to extract authentic difficulty counts if present in GFG Next.js payload
        const schoolMatch = unescaped.match(/"school"\s*:\s*\{\s*"count"\s*:\s*(\d+)/i) || unescaped.match(/"School"\s*:\s*(\d+)/i);
        const basicMatch = unescaped.match(/"basic"\s*:\s*\{\s*"count"\s*:\s*(\d+)/i) || unescaped.match(/"Basic"\s*:\s*(\d+)/i);
        const easyMatch = unescaped.match(/"easy"\s*:\s*\{\s*"count"\s*:\s*(\d+)/i) || unescaped.match(/"Easy"\s*:\s*(\d+)/i);
        const medMatch = unescaped.match(/"medium"\s*:\s*\{\s*"count"\s*:\s*(\d+)/i) || unescaped.match(/"Medium"\s*:\s*(\d+)/i);
        const hardMatch = unescaped.match(/"hard"\s*:\s*\{\s*"count"\s*:\s*(\d+)/i) || unescaped.match(/"Hard"\s*:\s*(\d+)/i);

        if (schoolMatch || basicMatch || easyMatch || medMatch || hardMatch) {
          const school = schoolMatch ? parseInt(schoolMatch[1], 10) : 0;
          const basic = basicMatch ? parseInt(basicMatch[1], 10) : 0;
          const easy = easyMatch ? parseInt(easyMatch[1], 10) : 0;
          easySolved = school + basic + easy;
          mediumSolved = medMatch ? parseInt(medMatch[1], 10) : 0;
          hardSolved = hardMatch ? parseInt(hardMatch[1], 10) : 0;
        }
      } catch {
        // continue
      }
    } else {
      // Fallback regex in case HTML format differs
      const altSolved = html.match(/Problems Solved:\s*(\d+)/i) || html.match(/total_problems_solved&quot;:(\d+)/i);
      if (altSolved) totalSolved = parseInt(altSolved[1], 10);

      const altScore = html.match(/Coding Score:\s*(\d+)/i) || html.match(/score&quot;:(\d+)/i);
      if (altScore) score = parseInt(altScore[1], 10);
    }

    // Fetch solved problems list & difficulty breakdown from GFG Practice API
    const recent_problems: NormalizedProblem[] = [];
    try {
      const subRes = await this.fetchWithTimeout(
        'https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CodePulse/1.0'
          },
          body: JSON.stringify({ handle: username, requestType: '', year: '', month: '' })
        }
      );
      if (subRes.ok) {
        const rawText = await subRes.text();
        if (rawText.trim().startsWith('{')) {
          const subJson = JSON.parse(rawText) as {
            status?: string;
            count?: number;
            result?: Record<string, Record<string, { slug?: string; pname?: string; user_subtime?: string }>>;
          };
          if (subJson?.result && typeof subJson.result === 'object') {
            let apiEasy = 0;
            let apiMedium = 0;
            let apiHard = 0;

            for (const [bucket, items] of Object.entries(subJson.result)) {
              if (!items || typeof items !== 'object') continue;
              const lowerBucket = bucket.toLowerCase();
              let mappedDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Other' = 'Other';
              if (lowerBucket === 'school' || lowerBucket === 'basic' || lowerBucket === 'easy') {
                mappedDifficulty = 'Easy';
              } else if (lowerBucket === 'medium') {
                mappedDifficulty = 'Medium';
              } else if (lowerBucket === 'hard') {
                mappedDifficulty = 'Hard';
              }

              for (const [pid, item] of Object.entries(items)) {
                if (!item) continue;
                if (mappedDifficulty === 'Easy') apiEasy += 1;
                else if (mappedDifficulty === 'Medium') apiMedium += 1;
                else if (mappedDifficulty === 'Hard') apiHard += 1;

                const pName = item.pname?.trim();
                const pSlug = item.slug?.trim() || (pName ? pName.toLowerCase().replace(/[^a-z0-9]+/g, '-') : pid);
                if (!pName && !pSlug) continue;

                let solvedAt = new Date().toISOString();
                if (item.user_subtime) {
                  const parsed = new Date(item.user_subtime.replace(' ', 'T') + 'Z');
                  if (!Number.isNaN(parsed.getTime())) {
                    solvedAt = parsed.toISOString();
                  }
                }

                const clampedSolvedAt = new Date(solvedAt).getTime() > Date.now() ? new Date().toISOString() : solvedAt;

                recent_problems.push({
                  platform: 'geeksforgeeks',
                  external_id: `gfg_${pSlug}`,
                  title: pName || pSlug,
                  slug: pSlug,
                  url: `https://www.geeksforgeeks.org/problems/${pSlug}/1`,
                  difficulty: mappedDifficulty,
                  solved_at: clampedSolvedAt
                });
              }
            }

            recent_problems.sort((a, b) => (a.solved_at < b.solved_at ? 1 : -1));

            if (easySolved === 0 && mediumSolved === 0 && hardSolved === 0 && (apiEasy + apiMedium + apiHard > 0)) {
              easySolved = apiEasy;
              mediumSolved = apiMedium;
              hardSolved = apiHard;
            }
            if (totalSolved === 0 && typeof subJson.count === 'number' && subJson.count > 0) {
              totalSolved = subJson.count;
            }
          }
        }
      }
    } catch {
      // Non-fatal: fall back to SSR HTML extraction below
    }

    // Fallback: extract recent solved problems if present in SSR HTML payload
    if (recent_problems.length === 0 && unescaped) {
      const problemMatches = [...unescaped.matchAll(/"problem_name"\s*:\s*"([^"]+)"(?:,\s*"problem_slug"\s*:\s*"([^"]+)")?/g)];
      for (const m of problemMatches.slice(0, 20)) {
        const pName = m[1];
        const pSlug = m[2] || pName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        recent_problems.push({
          platform: 'geeksforgeeks',
          external_id: `gfg_${pSlug}`,
          title: pName,
          slug: pSlug,
          url: `https://www.geeksforgeeks.org/problems/${pSlug}/1`,
          difficulty: 'Other',
          solved_at: new Date().toISOString()
        });
      }
    }

    // Authentic topic extraction from resolved problems (no synthetic constants)
    const topics: Record<string, number> = {};
    for (const p of recent_problems) {
      if (p.topic) {
        topics[p.topic] = (topics[p.topic] || 0) + 1;
      }
    }

    // GFG public profile does not expose a daily calendar API, so activities list is empty
    const activities: NormalizedActivity[] = [];

    return {
      platform: 'geeksforgeeks',
      username,
      profile_url: url,
      total_solved: totalSolved,
      easy_solved: easySolved,
      medium_solved: mediumSolved,
      hard_solved: hardSolved,
      rating: score, // GFG uses coding score as rating metric
      rank: instituteRank,
      current_streak: currentStreak,
      longest_streak: longestStreak,
      total_submissions: totalSubmissions > 0 ? totalSubmissions : totalSolved,
      active_days: longestStreak > 0 ? longestStreak : (currentStreak > 0 ? currentStreak : 0),
      topics,
      recent_problems,
      contests: [],
      activities
    };
  }
}
