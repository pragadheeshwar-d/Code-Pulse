export const SCORING_VERSION = 'v1.0';

export const SCORING_WEIGHTS = {
  problemSolving: 0.35,
  contest: 0.25,
  consistency: 0.15,
  difficulty: 0.15,
  improvement: 0.10
} as const;

export type LeaderboardPlatform =
  | 'leetcode'
  | 'codechef'
  | 'codeforces'
  | 'geeksforgeeks'
  | 'atcoder';

export interface PlatformSnapshotInput {
  platform: LeaderboardPlatform;
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  rating: number | null;
  highestRating: number | null;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  contestCount: number;
  priorTotalSolved?: number | null;
  priorRating?: number | null;
}

export interface ScoringInput {
  platforms: PlatformSnapshotInput[];
  /**
   * Deduplicated count of unique problems solved across user_problems (if available).
   * Combined conservatively with snapshot totals without double-counting.
   */
  deduplicatedProblemCount: number;
  monthlySolvedCount: number;
  weeklySolvedCount: number;
}

export interface ComputedLeaderboardScores {
  overallScore: number;
  problemSolvingScore: number;
  contestScore: number;
  consistencyScore: number;
  difficultyScore: number;
  improvementScore: number;
  verifiedProblemsCount: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  contestRatingNorm: number;
  monthlyProblemsCount: number;
  weeklyProblemsCount: number;
  scoringVersion: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Normalizes platform-specific ratings onto a 0–100 scale so different
 * rating systems (Codeforces Elo, LeetCode, CodeChef, AtCoder, GFG score)
 * are never compared as raw equal units. Returns null when rating is absent.
 */
export function normalizePlatformRating(
  platform: string,
  rating: number | null | undefined
): number | null {
  if (rating === null || rating === undefined || !Number.isFinite(rating) || rating <= 0) {
    return null;
  }

  switch (platform) {
    case 'codeforces':
      return round2(clamp(((rating - 800) / (2600 - 800)) * 100, 5, 100));
    case 'leetcode':
      return round2(clamp(((rating - 1200) / (2800 - 1200)) * 100, 5, 100));
    case 'codechef':
      return round2(clamp(((rating - 1000) / (2600 - 1000)) * 100, 5, 100));
    case 'atcoder':
      return round2(clamp((rating / 2400) * 100, 5, 100));
    case 'geeksforgeeks':
      // GFG exposes coding score rather than Elo rating
      return round2(clamp((rating / 3000) * 100, 5, 100));
    default:
      return null;
  }
}

/**
 * Computes transparent normalized 0–100 component scores and the weighted
 * final score. Missing platform metrics contribute 0 rather than invented values.
 *
 * Tie-breaking order (applied by query/ranking layer):
 * 1. overallScore DESC
 * 2. verifiedProblemsCount DESC
 * 3. contestScore DESC
 * 4. currentStreak DESC
 * 5. account created_at ASC / username ASC
 */
export function computeLeaderboardScores(input: ScoringInput): ComputedLeaderboardScores {
  if (!input.platforms || input.platforms.length === 0) {
    return {
      overallScore: 0,
      problemSolvingScore: 0,
      contestScore: 0,
      consistencyScore: 0,
      difficultyScore: 0,
      improvementScore: 0,
      verifiedProblemsCount: 0,
      currentStreak: 0,
      longestStreak: 0,
      activeDays: 0,
      contestRatingNorm: 0,
      monthlyProblemsCount: 0,
      weeklyProblemsCount: 0,
      scoringVersion: SCORING_VERSION
    };
  }

  // Sum per-platform verified totals (each platform has distinct external IDs)
  // and ensure we never fall below deduplicated user_problems count.
  const snapshotTotalSolved = input.platforms.reduce(
    (sum, p) => sum + Math.max(0, p.totalSolved || 0),
    0
  );
  const verifiedProblemsCount = Math.max(snapshotTotalSolved, Math.max(0, input.deduplicatedProblemCount));

  // 1. Problem Solving (0–100): logarithmic saturation around 1500 problems
  const problemSolvingScore =
    verifiedProblemsCount > 0
      ? round2(clamp((Math.log10(verifiedProblemsCount + 1) / Math.log10(1501)) * 100, 0, 100))
      : 0;

  // 2. Contest Performance (0–100): average of top-2 normalized ratings (weighted towards peak)
  const normRatings = input.platforms
    .map((p) => {
      const currentNorm = normalizePlatformRating(p.platform, p.rating);
      const peakNorm = normalizePlatformRating(p.platform, p.highestRating);
      if (currentNorm === null && peakNorm === null) return null;
      if (currentNorm !== null && peakNorm !== null) {
        return currentNorm * 0.7 + peakNorm * 0.3;
      }
      return currentNorm ?? peakNorm;
    })
    .filter((v): v is number => v !== null)
    .sort((a, b) => b - a);

  const contestScore =
    normRatings.length > 0
      ? round2(
          normRatings.slice(0, 2).reduce((s, v) => s + v, 0) /
            Math.min(2, normRatings.length)
        )
      : 0;

  // 3. Consistency (0–100): streak (up to 60 pts @ 60d) + active days (up to 40 pts @ 180d)
  const currentStreak = input.platforms.reduce((m, p) => Math.max(m, p.currentStreak || 0), 0);
  const longestStreak = input.platforms.reduce((m, p) => Math.max(m, p.longestStreak || 0), 0);
  const activeDays = input.platforms.reduce((m, p) => Math.max(m, p.activeDays || 0), 0);
  const streakPart = clamp((currentStreak / 60) * 60, 0, 60);
  const activePart = clamp((activeDays / 180) * 40, 0, 40);
  const consistencyScore = round2(streakPart + activePart);

  // 4. Difficulty Achievements (0–100): weighted Easy (1x), Medium (2.5x), Hard (5x) vs 1500 benchmark
  const weightedDifficulty = input.platforms.reduce(
    (sum, p) =>
      sum +
      Math.max(0, p.easySolved || 0) * 1 +
      Math.max(0, p.mediumSolved || 0) * 2.5 +
      Math.max(0, p.hardSolved || 0) * 5,
    0
  );
  const difficultyScore =
    weightedDifficulty > 0
      ? round2(clamp((weightedDifficulty / 1500) * 100, 0, 100))
      : 0;

  // 5. Recent Improvement (0–100): solved delta + positive rating delta vs prior snapshot
  let solvedDelta = 0;
  let ratingDelta = 0;
  let hasPrior = false;
  for (const p of input.platforms) {
    if (p.priorTotalSolved !== null && p.priorTotalSolved !== undefined) {
      hasPrior = true;
      solvedDelta += Math.max(0, (p.totalSolved || 0) - p.priorTotalSolved);
    }
    if (
      p.priorRating !== null &&
      p.priorRating !== undefined &&
      p.rating !== null &&
      p.rating !== undefined
    ) {
      hasPrior = true;
      ratingDelta += Math.max(0, p.rating - p.priorRating);
    }
  }
  const improvementScore = hasPrior
    ? round2(clamp((solvedDelta / 30) * 70 + (ratingDelta / 150) * 30, 0, 100))
    : 0;

  const overallScore = round2(
    problemSolvingScore * SCORING_WEIGHTS.problemSolving +
      contestScore * SCORING_WEIGHTS.contest +
      consistencyScore * SCORING_WEIGHTS.consistency +
      difficultyScore * SCORING_WEIGHTS.difficulty +
      improvementScore * SCORING_WEIGHTS.improvement
  );

  return {
    overallScore,
    problemSolvingScore,
    contestScore,
    consistencyScore,
    difficultyScore,
    improvementScore,
    verifiedProblemsCount,
    currentStreak,
    longestStreak,
    activeDays,
    contestRatingNorm: contestScore,
    monthlyProblemsCount: Math.max(0, input.monthlySolvedCount || 0),
    weeklyProblemsCount: Math.max(0, input.weeklySolvedCount || 0),
    scoringVersion: SCORING_VERSION
  };
}

export function getPeriodKeys(date = new Date()): {
  daily: string;
  weekly: string;
  monthly: string;
  all_time: string;
} {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');

  // ISO week number
  const target = new Date(Date.UTC(yyyy, date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((target.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

  return {
    daily: `${yyyy}-${mm}-${dd}`,
    weekly: `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    monthly: `${yyyy}-${mm}`,
    all_time: 'all'
  };
}
