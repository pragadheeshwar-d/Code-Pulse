import { BaseCollector, CollectorFetchOptions } from './base.collector.js';
import { NormalizedProfileData, NormalizedProblem, NormalizedContest, NormalizedActivity } from '../types/index.js';

export interface KenkooooSubmission {
  id: number;
  epoch_second: number;
  problem_id: string;
  contest_id: string;
  user_id: string;
  language: string;
  point: number;
  length: number;
  result: string;
  execution_time?: number;
}

export interface AtCoderHistoryEntry {
  IsRated: boolean;
  Place: number;
  OldRating: number;
  NewRating: number;
  Performance: number;
  InnerPerformance?: number;
  ContestScreenName: string;
  ContestName: string;
  ContestNameEn?: string;
  EndTime: string;
}

interface ProblemModelEntry {
  difficulty?: number;
}

export interface AtCoderAcceptedStatsResult {
  available: boolean;
  acCount: number | null;
  acRank: number | null;
  streakCount: number | null;
  streakAvailable: boolean;
}

export interface AtCoderSubmissionHistoryResult {
  complete: boolean;
  submissions: KenkooooSubmission[];
  fetchedPages: number;
  error?: string;
}

export interface AtCoderRatingHistoryResult {
  available: boolean;
  httpStatus: number | null;
  notFound: boolean;
  history: AtCoderHistoryEntry[];
  error?: string;
}

// In-memory TTL cache for problem difficulty models (shared across requests)
let cachedProblemModels: Record<string, ProblemModelEntry> | null = null;
let cachedProblemModelsAt = 0;
const MODELS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function getAtCoderRatingColor(rating: number | null): string {
  if (rating === null || rating === undefined) return 'Unrated';
  if (rating < 400) return 'Gray';
  if (rating < 800) return 'Brown';
  if (rating < 1200) return 'Green';
  if (rating < 1600) return 'Cyan';
  if (rating < 2000) return 'Blue';
  if (rating < 2400) return 'Yellow';
  if (rating < 2800) return 'Orange';
  return 'Red';
}

export function clearAtCoderModelsCache(): void {
  cachedProblemModels = null;
  cachedProblemModelsAt = 0;
}

export class AtCoderCollector extends BaseCollector {
  readonly platform = 'atcoder' as const;

  /**
   * Sub-collector A: Profile existence via Kenkoooo API (primary) + history JSON (secondary).
   * Does not depend on HTML scraping of https://atcoder.jp/users/{username}.
   */
  async checkProfileExistence(username: string): Promise<boolean> {
    const clean = username.trim();
    if (!clean || !/^[A-Za-z0-9_]{1,32}$/.test(clean)) {
      return false;
    }

    // 1. Primary: Kenkoooo ac_rank API (200 with numeric count for existing users, 404 for missing)
    try {
      const rankRes = await this.fetchWithRetry(
        `https://kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user=${encodeURIComponent(clean)}`,
        {},
        8000,
        1
      );
      if (rankRes.ok) {
        const rankData: any = await rankRes.json();
        if (rankData && typeof rankData.count === 'number') {
          return true;
        }
      }
      if (rankRes.status === 404) {
        // Note: atcoder.jp/users/<nonexistent>/history/json returns 200 [], so only accept non-empty history
        try {
          const histRes = await this.fetchWithRetry(
            `https://atcoder.jp/users/${encodeURIComponent(clean)}/history/json`,
            {},
            6000,
            0
          );
          if (histRes.ok) {
            const data = await histRes.json();
            return Array.isArray(data) && data.length > 0;
          }
        } catch {
          // Ignore secondary check failure
        }
        return false;
      }
    } catch {
      // Fall through to secondary JSON check
    }

    // 2. Secondary: official AtCoder history JSON (only if non-empty, since nonexistent users return [])
    try {
      const historyUrl = `https://atcoder.jp/users/${encodeURIComponent(clean)}/history/json`;
      const res = await this.fetchWithRetry(historyUrl, {}, 8000, 1);
      if (res.status === 404) return false;
      if (res.ok) {
        const data = await res.json();
        return Array.isArray(data) && data.length > 0;
      }
    } catch {
      // Non-fatal
    }

    return false;
  }

  async validateUsername(username: string): Promise<boolean> {
    return this.checkProfileExistence(username);
  }

  /**
   * Sub-collector B: Accepted problem & streak summary via Kenkoooo API.
   */
  async fetchAcceptedProblemStats(username: string): Promise<AtCoderAcceptedStatsResult> {
    const clean = username.trim();
    let acCount: number | null = null;
    let acRank: number | null = null;
    let available = false;
    let streakCount: number | null = null;
    let streakAvailable = false;

    try {
      const rankRes = await this.fetchWithRetry(
        `https://kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user=${encodeURIComponent(clean)}`,
        {},
        8000,
        2
      );
      if (rankRes.ok) {
        const rankData: any = await rankRes.json();
        if (rankData && typeof rankData.count === 'number') {
          acCount = rankData.count;
          acRank = typeof rankData.rank === 'number' ? rankData.rank : null;
          available = true;
        }
      }
    } catch {
      // Independent error isolation
    }

    try {
      const streakRes = await this.fetchWithRetry(
        `https://kenkoooo.com/atcoder/atcoder-api/v3/user/streak_rank?user=${encodeURIComponent(clean)}`,
        {},
        6000,
        1
      );
      if (streakRes.ok) {
        const streakData: any = await streakRes.json();
        if (streakData && typeof streakData.count === 'number') {
          streakCount = streakData.count;
          streakAvailable = true;
        }
      }
    } catch {
      // Independent error isolation
    }

    return { available, acCount, acRank, streakCount, streakAvailable };
  }

  /**
   * Sub-collector C: Paginated submission history via Kenkoooo v3 API.
   */
  async fetchSubmissionHistory(username: string, fromSecond = 0): Promise<AtCoderSubmissionHistoryResult> {
    const clean = username.trim();
    const submissions: KenkooooSubmission[] = [];
    let complete = true;
    let fetchedPages = 0;
    let cursor = fromSecond;
    const MAX_PAGES = 20;

    try {
      while (fetchedPages < MAX_PAGES) {
        const subUrl = `https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(clean)}&from_second=${cursor}`;
        const subRes = await this.fetchWithRetry(subUrl, {}, 12000, 2);
        if (!subRes.ok) {
          complete = false;
          return { complete, submissions, fetchedPages, error: `HTTP ${subRes.status}` };
        }
        const batch: unknown = await subRes.json();
        if (!Array.isArray(batch)) {
          complete = false;
          return { complete, submissions, fetchedPages, error: 'Malformed submissions response' };
        }
        fetchedPages++;
        const typedBatch = batch as KenkooooSubmission[];
        submissions.push(...typedBatch);

        if (typedBatch.length < 500) {
          break;
        }

        const maxEpoch = typedBatch.reduce((max, s) => (s.epoch_second > max ? s.epoch_second : max), cursor);
        if (maxEpoch < cursor) {
          break;
        }
        cursor = maxEpoch + 1;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      if (fetchedPages >= MAX_PAGES) {
        complete = false;
      }
    } catch (err: any) {
      complete = false;
      return { complete, submissions, fetchedPages, error: err?.message || 'Submission fetch failed' };
    }

    return { complete, submissions, fetchedPages };
  }

  /**
   * Sub-collector D & E: Contest participation & rating history from official AtCoder JSON.
   * Independent error handling: a 403/5xx/timeout here never fails solved-problem sync.
   */
  async fetchRatingAndContestHistory(username: string): Promise<AtCoderRatingHistoryResult> {
    const clean = username.trim();
    try {
      const historyUrl = `https://atcoder.jp/users/${encodeURIComponent(clean)}/history/json`;
      const historyRes = await this.fetchWithRetry(historyUrl, {}, 8000, 1);
      if (historyRes.status === 404) {
        return {
          available: false,
          httpStatus: 404,
          notFound: true,
          history: [],
          error: `AtCoder user '${clean}' not found.`
        };
      }
      if (!historyRes.ok) {
        return {
          available: false,
          httpStatus: historyRes.status,
          notFound: false,
          history: [],
          error: `HTTP ${historyRes.status}`
        };
      }
      const historyJson: unknown = await historyRes.json();
      if (!Array.isArray(historyJson)) {
        return {
          available: false,
          httpStatus: historyRes.status,
          notFound: false,
          history: [],
          error: 'Invalid history JSON format'
        };
      }
      return {
        available: true,
        httpStatus: historyRes.status,
        notFound: false,
        history: historyJson as AtCoderHistoryEntry[]
      };
    } catch (err: any) {
      return {
        available: false,
        httpStatus: null,
        notFound: false,
        history: [],
        error: err?.message || 'Rating history request failed'
      };
    }
  }

  private async getProblemModels(): Promise<Record<string, ProblemModelEntry> | null> {
    const now = Date.now();
    if (cachedProblemModels && now - cachedProblemModelsAt < MODELS_CACHE_TTL_MS) {
      return cachedProblemModels;
    }

    try {
      const res = await this.fetchWithTimeout('https://kenkoooo.com/atcoder/resources/problem-models.json', {}, 6000);
      if (!res.ok) return cachedProblemModels;
      const json: any = await res.json();
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        cachedProblemModels = json;
        cachedProblemModelsAt = now;
        return cachedProblemModels;
      }
    } catch {
      // Non-fatal: difficulty will be marked 'Other' when unavailable
    }
    return cachedProblemModels;
  }

  private mapDifficulty(rawDiff?: number): 'Easy' | 'Medium' | 'Hard' | 'Other' {
    if (typeof rawDiff !== 'number' || !Number.isFinite(rawDiff)) return 'Other';
    if (rawDiff < 800) return 'Easy';
    if (rawDiff < 1600) return 'Medium';
    return 'Hard';
  }

  private getContestCategory(contestId: string): string {
    const lower = (contestId || '').toLowerCase();
    if (lower.startsWith('abc')) return 'AtCoder Beginner Contest';
    if (lower.startsWith('arc')) return 'AtCoder Regular Contest';
    if (lower.startsWith('agc')) return 'AtCoder Grand Contest';
    if (lower.startsWith('ahc')) return 'AtCoder Heuristic Contest';
    return 'AtCoder Other';
  }

  async fetchProfile(username: string, options?: CollectorFetchOptions): Promise<NormalizedProfileData> {
    const clean = username.trim();
    if (!clean) {
      throw new Error('AtCoder username is required.');
    }

    let fromSecond = 0;
    if (options?.syncCursor) {
      const parsed = parseInt(options.syncCursor, 10);
      if (!isNaN(parsed) && parsed > 0) {
        fromSecond = parsed;
      }
    }

    // Run independent sub-collectors (sequential/bounded to respect Worker CPU & rate limits)
    const ratingResult = await this.fetchRatingAndContestHistory(clean);
    if (ratingResult.notFound) {
      throw new Error(`AtCoder user '${clean}' not found.`);
    }

    const acceptedStats = await this.fetchAcceptedProblemStats(clean);
    const submissionResult = await this.fetchSubmissionHistory(clean, fromSecond);

    if (!ratingResult.available && !acceptedStats.available && !submissionResult.complete) {
      throw new Error(`Unable to fetch AtCoder profile data for '${clean}' from Kenkoooo or AtCoder.`);
    }

    const models = await this.getProblemModels();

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
    let maxEpochSeen = options?.syncCursor ? parseInt(options.syncCursor, 10) || 0 : 0;

    for (const sub of submissionResult.submissions) {
      if (!sub || !sub.problem_id) continue;
      if (typeof sub.epoch_second === 'number' && sub.epoch_second >= maxEpochSeen) {
        maxEpochSeen = sub.epoch_second + 1;
      }

      const verdict = sub.result || 'UNKNOWN';
      verdictDistribution[verdict] = (verdictDistribution[verdict] || 0) + 1;

      if (sub.language) {
        languageDistribution[sub.language] = (languageDistribution[sub.language] || 0) + 1;
      }

      const subDate = new Date((sub.epoch_second || 0) * 1000).toISOString().split('T')[0];
      if (!dateActivityMap[subDate]) {
        dateActivityMap[subDate] = { solved: 0, submissions: 0 };
      }
      dateActivityMap[subDate].submissions += 1;

      if (verdict === 'AC') {
        acceptedSubmissions += 1;
        if (!solvedSet.has(sub.problem_id)) {
          solvedSet.add(sub.problem_id);
          dateActivityMap[subDate].solved += 1;

          const modelEntry = models?.[sub.problem_id];
          const diff = this.mapDifficulty(modelEntry?.difficulty);
          if (diff === 'Easy') easySolved++;
          else if (diff === 'Medium') mediumSolved++;
          else if (diff === 'Hard') hardSolved++;

          const category = this.getContestCategory(sub.contest_id);
          topics[category] = (topics[category] || 0) + 1;

          recent_problems.push({
            platform: 'atcoder',
            external_id: sub.problem_id,
            title: sub.problem_id.toUpperCase(),
            slug: sub.problem_id,
            url: `https://atcoder.jp/contests/${sub.contest_id}/tasks/${sub.problem_id}`,
            difficulty: diff,
            topic: category,
            solved_at: new Date((sub.epoch_second || 0) * 1000).toISOString()
          });
        }
      }
    }

    recent_problems.sort((a, b) => (a.solved_at < b.solved_at ? 1 : -1));

    let currentRating: number | null = null;
    let highestRating: number | null = null;
    const contests: NormalizedContest[] = ratingResult.history.map((entry) => {
      const contestSlug = (entry.ContestScreenName || '').split('.')[0] || entry.ContestScreenName;
      if (entry.IsRated && typeof entry.NewRating === 'number') {
        currentRating = entry.NewRating;
        if (highestRating === null || entry.NewRating > highestRating) {
          highestRating = entry.NewRating;
        }
      }
      return {
        platform: 'atcoder',
        external_contest_id: contestSlug,
        name: entry.ContestNameEn || entry.ContestName || contestSlug,
        contest_date: entry.EndTime ? new Date(entry.EndTime).toISOString() : new Date().toISOString(),
        url: `https://atcoder.jp/contests/${contestSlug}`,
        rank: typeof entry.Place === 'number' ? entry.Place : undefined,
        rating_before: typeof entry.OldRating === 'number' ? entry.OldRating : undefined,
        rating_after: typeof entry.NewRating === 'number' ? entry.NewRating : undefined,
        rating_change:
          typeof entry.NewRating === 'number' && typeof entry.OldRating === 'number'
            ? entry.NewRating - entry.OldRating
            : undefined,
        performance: typeof entry.Performance === 'number' ? entry.Performance : undefined
      };
    });

    const ratingColor = ratingResult.available ? getAtCoderRatingColor(currentRating) : null;
    const activeDates = Object.keys(dateActivityMap).sort();
    const { currentStreak, longestStreak } = this.calculateStreaks(activeDates);

    const activities: NormalizedActivity[] = Object.entries(dateActivityMap).map(([date, act]) => ({
      platform: 'atcoder',
      activity_date: date,
      problems_solved: act.solved,
      submissions: act.submissions
    }));

    const totalSolved = acceptedStats.acCount !== null
      ? Math.max(acceptedStats.acCount, solvedSet.size)
      : solvedSet.size;
    const totalSubmissions = submissionResult.submissions.length;
    const accuracy = totalSubmissions > 0 ? Math.round((acceptedSubmissions / totalSubmissions) * 1000) / 10 : null;

    return {
      platform: 'atcoder',
      username: clean,
      profile_url: `https://atcoder.jp/users/${encodeURIComponent(clean)}`,
      total_solved: totalSolved,
      easy_solved: easySolved,
      medium_solved: mediumSolved,
      hard_solved: hardSolved,
      rating: currentRating,
      highest_rating: highestRating,
      rank: null,
      current_rank: ratingColor,
      max_rank: highestRating !== null ? getAtCoderRatingColor(highestRating) : null,
      rating_color: ratingColor,
      contest_count: contests.length,
      accepted_submissions: acceptedSubmissions,
      accuracy,
      verdict_distribution: verdictDistribution,
      language_distribution: languageDistribution,
      sync_cursor: maxEpochSeen > 0 ? String(maxEpochSeen) : options?.syncCursor || null,
      data_completeness: {
        data_source: ratingResult.available ? 'kenkoooo_v3+atcoder_history' : 'kenkoooo_v3',
        submissions_complete: submissionResult.complete,
        history_available: ratingResult.available,
        history_status: ratingResult.httpStatus,
        ac_rank_available: acceptedStats.available,
        streak_rank_available: acceptedStats.streakAvailable,
        models_available: Boolean(models),
        fetched_pages: submissionResult.fetchedPages,
        incremental: Boolean(options?.syncCursor)
      },
      current_streak: currentStreak,
      longest_streak: Math.max(longestStreak, acceptedStats.streakCount ?? 0),
      total_submissions: totalSubmissions,
      active_days: activeDates.length,
      topics,
      recent_problems,
      contests,
      activities
    };
  }
}
