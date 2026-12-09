import type { D1Database } from '@cloudflare/workers-types';

const SCORING_VERSION = 'v1.0';
const WEIGHTS = { problemSolving: 0.35, contest: 0.25, consistency: 0.15, difficulty: 0.15, improvement: 0.10 };
const SUPPORTED_PLATFORMS = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder'] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function normalizePlatformRating(platform: string, rating: number | null | undefined): number | null {
  if (rating === null || rating === undefined || !Number.isFinite(rating) || rating <= 0) return null;
  switch (platform) {
    case 'codeforces': return round2(clamp(((rating - 800) / 1800) * 100, 5, 100));
    case 'leetcode': return round2(clamp(((rating - 1200) / 1600) * 100, 5, 100));
    case 'codechef': return round2(clamp(((rating - 1000) / 1600) * 100, 5, 100));
    case 'atcoder': return round2(clamp((rating / 2400) * 100, 5, 100));
    case 'geeksforgeeks': return round2(clamp((rating / 3000) * 100, 5, 100));
    default: return null;
  }
}

function derivePublicHandle(row: { username?: string | null; name?: string | null; email?: string | null; id: string }): string {
  if (row.username?.trim()) return row.username.trim();
  if (row.name?.trim()) {
    const slug = row.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }
  if (row.email?.includes('@')) {
    return row.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  }
  return row.id.slice(0, 12);
}

function getPeriodKeys(date = new Date()) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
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

export class WorkerLeaderboardService {
  constructor(private db: D1Database) {}

  async recalculateUserScore(userId: string): Promise<void> {
    const now = new Date();
    const nowIso = now.toISOString();
    const keys = getPeriodKeys(now);
    const monthPrefix = `${keys.monthly}%`;
    const weekStartIso = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);

    const { results: accounts } = await this.db.prepare(`
      SELECT id, platform, highest_rating, contest_count
      FROM platform_accounts
      WHERE user_id = ? AND is_verified = 1 AND connection_status != 'disconnected'
        AND platform IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder')
    `).bind(userId).all<any>();

    let totalSolved = 0;
    let weightedDiff = 0;
    let currentStreak = 0;
    let longestStreak = 0;
    let activeDays = 0;
    let solvedDelta = 0;
    let ratingDelta = 0;
    let hasPrior = false;
    const normRatings: number[] = [];

    for (const acc of accounts) {
      const { results: snaps } = await this.db.prepare(`
        SELECT total_solved, easy_solved, medium_solved, hard_solved,
               rating, highest_rating, current_streak, longest_streak, active_days
        FROM stat_snapshots
        WHERE platform_account_id = ?
        ORDER BY recorded_at DESC
        LIMIT 2
      `).bind(acc.id).all<any>();

      const latest = snaps[0];
      const prior = snaps[1];
      if (!latest) continue;

      totalSolved += Math.max(0, latest.total_solved || 0);
      weightedDiff +=
        Math.max(0, latest.easy_solved || 0) * 1 +
        Math.max(0, latest.medium_solved || 0) * 2.5 +
        Math.max(0, latest.hard_solved || 0) * 5;
      currentStreak = Math.max(currentStreak, latest.current_streak || 0);
      longestStreak = Math.max(longestStreak, latest.longest_streak || 0);
      activeDays = Math.max(activeDays, latest.active_days || 0);

      const curNorm = normalizePlatformRating(acc.platform, latest.rating);
      const peakNorm = normalizePlatformRating(acc.platform, latest.highest_rating ?? acc.highest_rating);
      if (curNorm !== null && peakNorm !== null) normRatings.push(curNorm * 0.7 + peakNorm * 0.3);
      else if (curNorm !== null || peakNorm !== null) normRatings.push((curNorm ?? peakNorm)!);

      if (prior) {
        hasPrior = true;
        solvedDelta += Math.max(0, (latest.total_solved || 0) - (prior.total_solved || 0));
        if (latest.rating != null && prior.rating != null) {
          ratingDelta += Math.max(0, latest.rating - prior.rating);
        }
      }
    }

    const dedup = await this.db.prepare(`
      SELECT COUNT(DISTINCT LOWER(COALESCE(NULLIF(p.slug, ''), p.title))) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
    `).bind(userId).first<{ cnt: number }>();

    const monthlyAct = await this.db.prepare(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date LIKE ?
    `).bind(userId, monthPrefix).first<{ cnt: number }>();

    const weeklyAct = await this.db.prepare(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date >= ?
    `).bind(userId, weekStartIso).first<{ cnt: number }>();

    const verifiedProblems = Math.max(totalSolved, dedup?.cnt || 0);
    const psScore = verifiedProblems > 0 ? round2(clamp((Math.log10(verifiedProblems + 1) / Math.log10(1501)) * 100, 0, 100)) : 0;
    normRatings.sort((a, b) => b - a);
    const contestScore = normRatings.length > 0
      ? round2(normRatings.slice(0, 2).reduce((s, v) => s + v, 0) / Math.min(2, normRatings.length))
      : 0;
    const consistencyScore = round2(clamp((currentStreak / 60) * 60, 0, 60) + clamp((activeDays / 180) * 40, 0, 40));
    const difficultyScore = weightedDiff > 0 ? round2(clamp((weightedDiff / 1500) * 100, 0, 100)) : 0;
    const improvementScore = hasPrior ? round2(clamp((solvedDelta / 30) * 70 + (ratingDelta / 150) * 30, 0, 100)) : 0;
    const overallScore = round2(
      psScore * WEIGHTS.problemSolving +
      contestScore * WEIGHTS.contest +
      consistencyScore * WEIGHTS.consistency +
      difficultyScore * WEIGHTS.difficulty +
      improvementScore * WEIGHTS.improvement
    );

    await this.db.prepare(`
      INSERT INTO leaderboard_scores (
        id, user_id, overall_score, problem_solving_score, contest_score,
        consistency_score, difficulty_score, improvement_score,
        verified_problems_count, current_streak, longest_streak, active_days,
        contest_rating_norm, monthly_problems_count, weekly_problems_count,
        scoring_version, calculated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        overall_score = excluded.overall_score,
        problem_solving_score = excluded.problem_solving_score,
        contest_score = excluded.contest_score,
        consistency_score = excluded.consistency_score,
        difficulty_score = excluded.difficulty_score,
        improvement_score = excluded.improvement_score,
        verified_problems_count = excluded.verified_problems_count,
        current_streak = excluded.current_streak,
        longest_streak = excluded.longest_streak,
        active_days = excluded.active_days,
        contest_rating_norm = excluded.contest_rating_norm,
        monthly_problems_count = excluded.monthly_problems_count,
        weekly_problems_count = excluded.weekly_problems_count,
        scoring_version = excluded.scoring_version,
        calculated_at = excluded.calculated_at
    `).bind(
      `lbs_${userId}`, userId, overallScore, psScore, contestScore,
      consistencyScore, difficultyScore, improvementScore,
      verifiedProblems, currentStreak, longestStreak, activeDays,
      contestScore, monthlyAct?.cnt || 0, weeklyAct?.cnt || 0,
      SCORING_VERSION, nowIso
    ).run();
  }

  async recalculateAll(): Promise<{ usersProcessed: number; calculatedAt: string }> {
    const { results: users } = await this.db.prepare(
      `SELECT id FROM users WHERE COALESCE(status, 'active') = 'active'`
    ).all<{ id: string }>();

    for (const u of users) {
      await this.recalculateUserScore(u.id);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const keys = getPeriodKeys(now);
    const { results: ranked } = await this.db.prepare(`
      SELECT ls.user_id, ls.overall_score, ls.verified_problems_count
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE COALESCE(u.status, 'active') = 'active'
        AND COALESCE(u.is_public, 1) = 1
        AND COALESCE(lp.visibility, 'public') = 'public'
        AND COALESCE(lp.show_in_global, 1) = 1
        AND ls.verified_problems_count > 0
      ORDER BY ls.overall_score DESC, ls.verified_problems_count DESC, ls.contest_score DESC, ls.current_streak DESC, u.created_at ASC
    `).all<{ user_id: string; overall_score: number; verified_problems_count: number }>();

    const stmts = ranked.map((r, idx) =>
      this.db.prepare(`
        INSERT INTO leaderboard_snapshots (
          id, period_type, period_key, user_id, rank, score, previous_rank, verified_problems_count, created_at
        ) VALUES (?, 'daily', ?, ?, ?, ?, NULL, ?, ?)
        ON CONFLICT(period_type, period_key, user_id) DO UPDATE SET
          rank = excluded.rank, score = excluded.score, verified_problems_count = excluded.verified_problems_count
      `).bind(`lbsn_daily_${keys.daily}_${r.user_id}`, keys.daily, r.user_id, idx + 1, r.overall_score, r.verified_problems_count, nowIso)
    );
    if (stmts.length > 0) await this.db.batch(stmts);
    return { usersProcessed: users.length, calculatedAt: nowIso };
  }

  async getOverview(viewerUserId?: string | null) {
    const totals = await this.db.prepare(`
      SELECT COUNT(*) as total_ranked_developers,
             COALESCE(SUM(ls.verified_problems_count), 0) as total_verified_problems,
             MAX(ls.calculated_at) as last_calculated_at
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE COALESCE(u.status, 'active') = 'active'
        AND COALESCE(u.is_public, 1) = 1
        AND COALESCE(lp.visibility, 'public') = 'public'
        AND COALESCE(lp.show_in_global, 1) = 1
        AND ls.verified_problems_count > 0
    `).first<any>();

    const { results: countries } = await this.db.prepare(`
      SELECT DISTINCT u.country FROM users u JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.country IS NOT NULL AND TRIM(u.country) != '' AND ls.verified_problems_count > 0 ORDER BY u.country ASC
    `).all<{ country: string }>();

    const { results: colleges } = await this.db.prepare(`
      SELECT DISTINCT u.college FROM users u JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.college IS NOT NULL AND TRIM(u.college) != '' AND ls.verified_problems_count > 0 ORDER BY u.college ASC
    `).all<{ college: string }>();

    let currentUserRank: number | null = null;
    if (viewerUserId) {
      const me = await this.getMyRanking(viewerUserId);
      currentUserRank = me.global_rank;
    }

    return {
      total_ranked_developers: totals?.total_ranked_developers || 0,
      total_verified_problems: totals?.total_verified_problems || 0,
      current_user_rank: currentUserRank,
      current_user_previous_rank: null,
      last_calculated_at: totals?.last_calculated_at || null,
      filters: {
        countries: countries.map((c) => c.country),
        colleges: colleges.map((c) => c.college),
        platforms: [...SUPPORTED_PLATFORMS]
      }
    };
  }

  async getRankings(opts: {
    category: string;
    viewerUserId?: string | null;
    period?: string;
    platform?: string;
    country?: string;
    college?: string;
    minProblems?: number;
    verifiedOnly?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(opts.page || 1));
    const limit = Math.min(50, Math.max(1, Number(opts.limit || 20)));
    const offset = (page - 1) * limit;

    const where: string[] = [
      "COALESCE(u.status, 'active') = 'active'",
      "COALESCE(u.is_public, 1) = 1",
      "COALESCE(lp.visibility, 'public') = 'public'",
      "COALESCE(lp.show_in_global, 1) = 1",
      opts.minProblems && opts.minProblems > 0 ? 'ls.verified_problems_count >= ?' : 'ls.verified_problems_count > 0'
    ];
    const params: any[] = [];
    if (opts.minProblems && opts.minProblems > 0) params.push(opts.minProblems);

    if (opts.verifiedOnly !== false) {
      where.push(`EXISTS (SELECT 1 FROM platform_accounts pa WHERE pa.user_id = u.id AND pa.is_verified = 1 AND pa.connection_status != 'disconnected')`);
    }
    if (opts.platform && opts.platform !== 'all') {
      where.push(`EXISTS (SELECT 1 FROM platform_accounts pa WHERE pa.user_id = u.id AND pa.platform = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected')`);
      params.push(opts.platform);
    }
    if (opts.country && opts.country !== 'all') {
      where.push('LOWER(TRIM(u.country)) = LOWER(TRIM(?))');
      params.push(opts.country);
    }
    if (opts.college && opts.college !== 'all') {
      where.push('LOWER(TRIM(u.college)) = LOWER(TRIM(?))');
      params.push(opts.college);
    }
    if (opts.search?.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      where.push("(LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.username, '')) LIKE ? OR LOWER(COALESCE(u.college, '')) LIKE ?)");
      params.push(q, q, q);
    }
    if (opts.category === 'friends') {
      if (!opts.viewerUserId) return { items: [], podium: [], pagination: { page, limit, total: 0, totalPages: 0 } };
      where.push('(u.id = ? OR EXISTS (SELECT 1 FROM leaderboard_follows lf WHERE lf.follower_user_id = ? AND lf.followed_user_id = u.id))');
      params.push(opts.viewerUserId, opts.viewerUserId);
    }
    if (opts.category === 'monthly' || opts.period === 'monthly') where.push('ls.monthly_problems_count > 0');
    else if (opts.period === 'weekly') where.push('ls.weekly_problems_count > 0');

    let orderBy = 'ls.overall_score DESC, ls.verified_problems_count DESC, ls.contest_score DESC, ls.current_streak DESC, u.created_at ASC';
    if (opts.category === 'monthly') orderBy = 'ls.monthly_problems_count DESC, ls.overall_score DESC, u.created_at ASC';
    else if (opts.category === 'streaks') orderBy = 'ls.current_streak DESC, ls.longest_streak DESC, ls.active_days DESC, ls.overall_score DESC';
    else if (opts.category === 'problems') orderBy = 'ls.verified_problems_count DESC, ls.difficulty_score DESC, ls.overall_score DESC';
    else if (opts.category === 'contests') orderBy = 'ls.contest_score DESC, ls.overall_score DESC';
    else if (opts.category === 'improved') orderBy = 'ls.improvement_score DESC, ls.overall_score DESC';
    else if (opts.period === 'weekly') orderBy = 'ls.weekly_problems_count DESC, ls.overall_score DESC';

    const whereSql = where.join(' AND ');
    const countRow = await this.db.prepare(`
      SELECT COUNT(*) as total FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE ${whereSql}
    `).bind(...params).first<{ total: number }>();

    const total = countRow?.total || 0;
    const { results: rows } = await this.db.prepare(`
      SELECT u.id as user_id, u.username, u.name, u.email, COALESCE(u.avatar_url, bu.image) as avatar_url, u.country, u.college, ls.*
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `).bind(...params, limit, offset).all<any>();

    const items = rows.map((r, idx) => ({
      rank: offset + idx + 1,
      previous_rank: null,
      rank_change: null,
      user_id: r.user_id,
      username: derivePublicHandle({ username: r.username, name: r.name, email: r.email, id: r.user_id }),
      display_name: r.name || 'Developer',
      avatar_url: r.avatar_url || null,
      country: r.country || null,
      college: r.college || null,
      is_verified: true,
      is_current_user: Boolean(opts.viewerUserId && opts.viewerUserId === r.user_id),
      is_following: false,
      overall_score: r.overall_score,
      problem_solving_score: r.problem_solving_score,
      contest_score: r.contest_score,
      consistency_score: r.consistency_score,
      difficulty_score: r.difficulty_score,
      improvement_score: r.improvement_score,
      verified_problems_count: r.verified_problems_count,
      monthly_problems_count: r.monthly_problems_count,
      weekly_problems_count: r.weekly_problems_count,
      current_streak: r.current_streak,
      longest_streak: r.longest_streak,
      scoring_version: r.scoring_version,
      calculated_at: r.calculated_at,
      platforms: []
    }));

    return {
      items,
      podium: page === 1 ? items.slice(0, 3) : [],
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    };
  }

  async getMyRanking(userId: string) {
    const score = await this.db.prepare('SELECT * FROM leaderboard_scores WHERE user_id = ?').bind(userId).first<any>();
    const userRow = await this.db.prepare('SELECT id, username, name, email, country, college FROM users WHERE id = ?').bind(userId).first<any>();
    return {
      ranked: Boolean(score && score.verified_problems_count > 0),
      unranked_reason: score && score.verified_problems_count > 0 ? null : 'Connect and verify a coding platform to appear on the leaderboard.',
      next_step: score && score.verified_problems_count > 0 ? null : 'Connect at least one platform and sync your profile.',
      user_id: userId,
      username: userRow ? derivePublicHandle({ username: userRow.username, name: userRow.name, email: userRow.email, id: userId }) : 'developer',
      display_name: userRow?.name || 'Developer',
      country: userRow?.country || null,
      college: userRow?.college || null,
      global_rank: null,
      country_rank: null,
      college_rank: null,
      overall_score: score?.overall_score ?? 0,
      verified_problems_count: score?.verified_problems_count ?? 0,
      current_streak: score?.current_streak ?? 0,
      platforms: []
    };
  }
}
