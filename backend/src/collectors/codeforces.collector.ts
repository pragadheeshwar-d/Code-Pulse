import { BaseCollector, CollectorFetchOptions } from './base.collector.js';
import { NormalizedProfileData, NormalizedProblem, NormalizedContest, NormalizedActivity } from '../types/index.js';

export class CodeforcesCollector extends BaseCollector {
  readonly platform = 'codeforces' as const;

  async validateUsername(username: string): Promise<boolean> {
    const clean = username.trim();
    if (!clean || !/^[A-Za-z0-9_.-]{1,64}$/.test(clean)) {
      return false;
    }
    try {
      const res = await this.fetchWithRetry(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(clean)}`,
        {},
        8000,
        1
      );
      if (!res.ok) return false;
      const data: any = await res.json();
      return data.status === 'OK' && Array.isArray(data.result) && data.result.length > 0;
    } catch {
      return false;
    }
  }

  async fetchProfile(username: string, options?: CollectorFetchOptions): Promise<NormalizedProfileData> {
    const clean = username.trim();
    if (!clean) {
      throw new Error('Codeforces handle is required.');
    }

    // 1. Fetch user info
    const infoRes = await this.fetchWithRetry(
      `https://codeforces.com/api/user.info?handles=${encodeURIComponent(clean)}`,
      {},
      10000,
      2
    );
    if (!infoRes.ok) {
      throw new Error(`Codeforces API error: HTTP ${infoRes.status}`);
    }
    const infoData: any = await infoRes.json();
    if (infoData.status !== 'OK' || !Array.isArray(infoData.result) || !infoData.result[0]) {
      throw new Error(`Codeforces user '${clean}' not found.`);
    }
    const user = infoData.result[0];

    // 2. Fetch submissions with pagination & optional incremental cursor (last seen submission id)
    const lastSeenSubId = options?.syncCursor ? parseInt(options.syncCursor, 10) : 0;
    const validCursor = !isNaN(lastSeenSubId) && lastSeenSubId > 0 ? lastSeenSubId : 0;

    const submissions: any[] = [];
    let submissionsComplete = true;
    let fetchedPages = 0;
    const PAGE_SIZE = 1000;
    const MAX_PAGES = 10; // Up to 10,000 submissions per sync

    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const from = page * PAGE_SIZE + 1;
        const statusRes = await this.fetchWithRetry(
          `https://codeforces.com/api/user.status?handle=${encodeURIComponent(user.handle)}&from=${from}&count=${PAGE_SIZE}`,
          {},
          12000,
          2
        );
        if (!statusRes.ok) {
          submissionsComplete = false;
          break;
        }
        const statusData: any = await statusRes.json();
        if (statusData.status !== 'OK' || !Array.isArray(statusData.result)) {
          submissionsComplete = false;
          break;
        }

        fetchedPages++;
        const batch: any[] = statusData.result;
        if (batch.length === 0) {
          break;
        }

        let hitCursor = false;
        for (const sub of batch) {
          if (validCursor > 0 && typeof sub.id === 'number' && sub.id <= validCursor) {
            hitCursor = true;
            break;
          }
          submissions.push(sub);
        }

        if (hitCursor || batch.length < PAGE_SIZE) {
          break;
        }

        if (page === MAX_PAGES - 1) {
          submissionsComplete = false;
        } else {
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
    } catch {
      submissionsComplete = false;
    }

    // 3. Fetch rating history / contests
    let contestHistory: any[] = [];
    let ratingHistoryAvailable = true;
    try {
      const ratingRes = await this.fetchWithRetry(
        `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(user.handle)}`,
        {},
        10000,
        2
      );
      if (ratingRes.ok) {
        const ratingData: any = await ratingRes.json();
        if (ratingData.status === 'OK' && Array.isArray(ratingData.result)) {
          contestHistory = ratingData.result;
        } else {
          ratingHistoryAvailable = false;
        }
      } else {
        ratingHistoryAvailable = false;
      }
    } catch {
      ratingHistoryAvailable = false;
    }

    // Process submissions
    const solvedSet = new Set<string>();
    const recent_problems: NormalizedProblem[] = [];
    const topics: Record<string, number> = {};
    const verdictDistribution: Record<string, number> = {};
    const languageDistribution: Record<string, number> = {};
    const dateActivityMap: Record<string, { solved: number; submissions: number }> = {};

    let easySolved = 0;
    let mediumSolved = 0;
    let hardSolved = 0;
    let acceptedSubmissions = 0;
    let newestSubId = validCursor;

    for (const sub of submissions) {
      if (!sub || !sub.problem) continue;

      if (typeof sub.id === 'number' && sub.id > newestSubId) {
        newestSubId = sub.id;
      }

      const verdict = sub.verdict || 'UNKNOWN';
      verdictDistribution[verdict] = (verdictDistribution[verdict] || 0) + 1;

      if (sub.programmingLanguage) {
        languageDistribution[sub.programmingLanguage] = (languageDistribution[sub.programmingLanguage] || 0) + 1;
      }

      const subDate = new Date((sub.creationTimeSeconds || 0) * 1000).toISOString().split('T')[0];
      if (!dateActivityMap[subDate]) {
        dateActivityMap[subDate] = { solved: 0, submissions: 0 };
      }
      dateActivityMap[subDate].submissions += 1;

      if (verdict === 'OK') {
        acceptedSubmissions += 1;
        const probId = sub.problem.contestId
          ? `${sub.problem.contestId}-${sub.problem.index}`
          : `${sub.problem.problemsetName || 'gym'}-${sub.problem.index || sub.problem.name}`;

        if (!solvedSet.has(probId)) {
          solvedSet.add(probId);
          dateActivityMap[subDate].solved += 1;

          const rating = sub.problem.rating;
          let diff: 'Easy' | 'Medium' | 'Hard' | 'Other' = 'Other';
          if (typeof rating === 'number') {
            if (rating <= 1200) {
              diff = 'Easy';
              easySolved++;
            } else if (rating <= 1900) {
              diff = 'Medium';
              mediumSolved++;
            } else {
              diff = 'Hard';
              hardSolved++;
            }
          }

          if (Array.isArray(sub.problem.tags)) {
            for (const tag of sub.problem.tags) {
              const formattedTag = this.formatTag(tag);
              topics[formattedTag] = (topics[formattedTag] || 0) + 1;
            }
          }

          recent_problems.push({
            platform: 'codeforces',
            external_id: probId,
            title: `${sub.problem.index ? sub.problem.index + '. ' : ''}${sub.problem.name}`,
            slug: probId,
            url: sub.problem.contestId
              ? `https://codeforces.com/contest/${sub.problem.contestId}/problem/${sub.problem.index}`
              : `https://codeforces.com/problemset/acmsguru/problem/99999/${sub.problem.index}`,
            difficulty: diff,
            topic: sub.problem.tags?.[0] ? this.formatTag(sub.problem.tags[0]) : undefined,
            solved_at: new Date((sub.creationTimeSeconds || 0) * 1000).toISOString()
          });
        }
      }
    }

    const activeDates = Object.keys(dateActivityMap).sort();
    const { currentStreak, longestStreak } = this.calculateStreaks(activeDates);

    const activities: NormalizedActivity[] = Object.entries(dateActivityMap).map(([date, act]) => ({
      platform: 'codeforces',
      activity_date: date,
      problems_solved: act.solved,
      submissions: act.submissions
    }));

    const contests: NormalizedContest[] = contestHistory.map((c: any) => ({
      platform: 'codeforces',
      external_contest_id: String(c.contestId),
      name: c.contestName,
      contest_date: new Date((c.ratingUpdateTimeSeconds || 0) * 1000).toISOString(),
      url: `https://codeforces.com/contest/${c.contestId}`,
      rank: c.rank,
      rating_before: c.oldRating,
      rating_after: c.newRating,
      rating_change: c.newRating - c.oldRating
    }));

    const totalSolved = solvedSet.size;
    const totalSubmissions = submissions.length;
    const accuracy = totalSubmissions > 0 ? Math.round((acceptedSubmissions / totalSubmissions) * 1000) / 10 : null;
    const highestRating = typeof user.maxRating === 'number'
      ? user.maxRating
      : (contests.length > 0 ? Math.max(...contests.map(c => c.rating_after ?? 0)) : null);

    return {
      platform: 'codeforces',
      username: user.handle,
      profile_url: `https://codeforces.com/profile/${encodeURIComponent(user.handle)}`,
      total_solved: totalSolved,
      easy_solved: easySolved,
      medium_solved: mediumSolved,
      hard_solved: hardSolved,
      rating: typeof user.rating === 'number' ? user.rating : null,
      highest_rating: highestRating,
      rank: null,
      current_rank: user.rank || null,
      max_rank: user.maxRank || null,
      rating_color: user.rank || null,
      contest_count: contests.length,
      accepted_submissions: acceptedSubmissions,
      accuracy,
      verdict_distribution: verdictDistribution,
      language_distribution: languageDistribution,
      sync_cursor: newestSubId > 0 ? String(newestSubId) : null,
      data_completeness: {
        submissions_complete: submissionsComplete,
        rating_history_available: ratingHistoryAvailable,
        fetched_pages: fetchedPages,
        incremental: validCursor > 0
      },
      current_streak: currentStreak,
      longest_streak: longestStreak,
      total_submissions: totalSubmissions,
      active_days: activeDates.length,
      topics,
      recent_problems,
      contests,
      activities,
      raw_metadata: {
        registration_time_seconds: user.registrationTimeSeconds ?? null,
        last_online_time_seconds: user.lastOnlineTimeSeconds ?? null,
        contribution: user.contribution ?? null,
        friend_of_count: user.friendOfCount ?? null
      }
    };
  }

  private formatTag(tag: string): string {
    const map: Record<string, string> = {
      dp: 'Dynamic Programming',
      greedy: 'Greedy',
      math: 'Math',
      'data structures': 'Data Structures',
      dfs: 'Depth-First Search',
      bfs: 'Breadth-First Search',
      trees: 'Trees',
      graphs: 'Graphs',
      strings: 'Strings',
      'binary search': 'Binary Search',
      sortings: 'Sorting',
      'two pointers': 'Two Pointers',
      'bit manipulation': 'Bit Manipulation',
      implementation: 'Implementation'
    };
    return map[tag.toLowerCase()] || tag.charAt(0).toUpperCase() + tag.slice(1);
  }
}
