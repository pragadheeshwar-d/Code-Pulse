import crypto from 'crypto';
import { getDb } from '../db/database.js';
import { withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import {
  computeLeaderboardScores,
  getPeriodKeys,
  LeaderboardPlatform,
  PlatformSnapshotInput
} from './leaderboard.scoring.js';

export type LeaderboardCategory =
  | 'global'
  | 'monthly'
  | 'streaks'
  | 'problems'
  | 'contests'
  | 'improved'
  | 'friends';

export type LeaderboardPeriod = 'all' | 'monthly' | 'weekly';

export interface LeaderboardQueryOptions {
  category: LeaderboardCategory;
  viewerUserId?: string | null;
  period?: LeaderboardPeriod;
  platform?: string;
  country?: string;
  college?: string;
  minProblems?: number;
  verifiedOnly?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PlatformStatSummary {
  platform: LeaderboardPlatform;
  username: string;
  is_verified: boolean;
  total_solved: number;
  rating: number | null;
  current_streak: number;
}

export interface LeaderboardEntry {
  rank: number;
  previous_rank: number | null;
  rank_change: number | null;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  country: string | null;
  college: string | null;
  is_verified: boolean;
  is_current_user: boolean;
  is_following: boolean;
  overall_score: number;
  problem_solving_score: number;
  contest_score: number;
  consistency_score: number;
  difficulty_score: number;
  improvement_score: number;
  verified_problems_count: number;
  monthly_problems_count: number;
  weekly_problems_count: number;
  current_streak: number;
  longest_streak: number;
  scoring_version: string;
  calculated_at: string;
  platforms: PlatformStatSummary[];
}

const SUPPORTED_PLATFORMS: LeaderboardPlatform[] = [
  'leetcode',
  'codechef',
  'codeforces',
  'geeksforgeeks',
  'atcoder'
];

function derivePublicHandle(row: { username?: string | null; name?: string | null; email?: string | null; id: string }): string {
  if (row.username && row.username.trim()) return row.username.trim();
  if (row.name && row.name.trim()) {
    const slug = row.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }
  if (row.email && row.email.includes('@')) {
    return row.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  }
  return row.id.slice(0, 12);
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class LeaderboardService {
  private cache = new Map<string, CacheEntry<any>>();
  private readonly CACHE_TTL_MS = 30_000;

  invalidateCache(): void {
    this.cache.clear();
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T): T {
    this.cache.set(key, { value, expiresAt: Date.now() + this.CACHE_TTL_MS });
    return value;
  }

  /**
   * Ensures cold-start databases with existing verified accounts have initial
   * precomputed leaderboard_scores without recalculating on every request.
   */
  private ensureInitialized(): void {
    const db = getDb();
    const row = db.prepare('SELECT COUNT(*) as cnt FROM leaderboard_scores').get() as { cnt: number };
    if (row && row.cnt > 0) return;

    const verifiedExists = db.prepare(`
      SELECT COUNT(*) as cnt FROM platform_accounts
      WHERE is_verified = 1 AND connection_status != 'disconnected'
    `).get() as { cnt: number };

    if (verifiedExists && verifiedExists.cnt > 0) {
      this.recalculateAll();
    }
  }

  /**
   * Computes and persists leaderboard_scores for a single user from verified
   * platform accounts and snapshots.
   */
  async recalculateUserScore(userId: string): Promise<void> {
    const db = getDb();
    await withAuthoritativeTransaction(
      {
        operationType: 'update',
        entityType: 'leaderboard-score',
        entityId: userId,
        payload: { userId, action: 'recalculate-score' },
        schemaVersion: 1
      },
      async (client) => {
        await client.query(`UPDATE leaderboard_scores SET updated_at = NOW() WHERE user_id = $1`, [userId]);
      },
      () => this.recalculateUserScoreInTransaction(db, userId)
    );
  }

  private recalculateUserScoreInTransaction(db: ReturnType<typeof getDb>, userId: string): void {
    const now = new Date();
    const nowIso = now.toISOString();
    const periodKeys = getPeriodKeys(now);
    const monthPrefix = `${periodKeys.monthly}%`;
    const weekStartIso = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);

    const accounts = db.prepare(`
      SELECT id, platform, highest_rating, contest_count
      FROM platform_accounts
      WHERE user_id = ? AND is_verified = 1 AND connection_status != 'disconnected'
        AND platform IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder')
    `).all(userId) as Array<{
      id: string;
      platform: LeaderboardPlatform;
      highest_rating: number | null;
      contest_count: number;
    }>;

    const platformInputs: PlatformSnapshotInput[] = [];

    for (const acc of accounts) {
      const snaps = db.prepare(`
        SELECT total_solved, easy_solved, medium_solved, hard_solved,
               rating, highest_rating, current_streak, longest_streak, active_days, contest_count
        FROM stat_snapshots
        WHERE platform_account_id = ?
        ORDER BY recorded_at DESC
        LIMIT 2
      `).all(acc.id) as Array<{
        total_solved: number;
        easy_solved: number;
        medium_solved: number;
        hard_solved: number;
        rating: number | null;
        highest_rating: number | null;
        current_streak: number;
        longest_streak: number;
        active_days: number;
        contest_count: number;
      }>;

      const latest = snaps[0];
      const prior = snaps[1];
      if (!latest) continue;

      platformInputs.push({
        platform: acc.platform,
        totalSolved: latest.total_solved || 0,
        easySolved: latest.easy_solved || 0,
        mediumSolved: latest.medium_solved || 0,
        hardSolved: latest.hard_solved || 0,
        rating: latest.rating,
        highestRating: latest.highest_rating ?? acc.highest_rating,
        currentStreak: latest.current_streak || 0,
        longestStreak: latest.longest_streak || 0,
        activeDays: latest.active_days || 0,
        contestCount: latest.contest_count || acc.contest_count || 0,
        priorTotalSolved: prior ? prior.total_solved : null,
        priorRating: prior ? prior.rating : null
      });
    }

    // Deduplicated problem count from user_problems across verified platforms
    const dedupRow = db.prepare(`
      SELECT COUNT(DISTINCT LOWER(COALESCE(NULLIF(p.slug, ''), p.title))) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
    `).get(userId) as { cnt: number };

    // Monthly & weekly solved counts from verified activity_records (or user_problems fallback)
    const monthlyAct = db.prepare(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date LIKE ?
    `).get(userId, monthPrefix) as { cnt: number };

    const weeklyAct = db.prepare(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date >= ?
    `).get(userId, weekStartIso) as { cnt: number };

    const monthlyProb = db.prepare(`
      SELECT COUNT(DISTINCT up.problem_id) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND up.solved_at LIKE ?
    `).get(userId, monthPrefix) as { cnt: number };

    const weeklyProb = db.prepare(`
      SELECT COUNT(DISTINCT up.problem_id) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND up.solved_at >= ?
    `).get(userId, weekStartIso) as { cnt: number };

    const scores = computeLeaderboardScores({
      platforms: platformInputs,
      deduplicatedProblemCount: dedupRow?.cnt || 0,
      monthlySolvedCount: Math.max(monthlyAct?.cnt || 0, monthlyProb?.cnt || 0),
      weeklySolvedCount: Math.max(weeklyAct?.cnt || 0, weeklyProb?.cnt || 0)
    });

    db.prepare(`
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
    `).run(
      `lbs_${userId}`,
      userId,
      scores.overallScore,
      scores.problemSolvingScore,
      scores.contestScore,
      scores.consistencyScore,
      scores.difficultyScore,
      scores.improvementScore,
      scores.verifiedProblemsCount,
      scores.currentStreak,
      scores.longestStreak,
      scores.activeDays,
      scores.contestRatingNorm,
      scores.monthlyProblemsCount,
      scores.weeklyProblemsCount,
      scores.scoringVersion,
      nowIso
    );

    this.invalidateCache();
  }

  /**
   * Recomputes all active users' scores and updates daily/monthly/all_time
   * ranking snapshots. Intended for background jobs & explicit refreshes.
   */
  async recalculateAll(): Promise<{ usersProcessed: number; calculatedAt: string }> {
    const db = getDb();
    const users = db.prepare(`
      SELECT id FROM users WHERE COALESCE(status, 'active') = 'active'
    `).all() as Array<{ id: string }>;

    const now = new Date();
    const nowIso = now.toISOString();
    const keys = getPeriodKeys(now);

    let ranked: Array<{ user_id: string; overall_score: number; verified_problems_count: number }> = [];

    const recordSnapshotBatch = (periodType: 'daily' | 'monthly' | 'all_time', periodKey: string) => {
      const priorRows = db.prepare(`
        SELECT user_id, rank FROM leaderboard_snapshots
        WHERE period_type = ? AND period_key != ?
        ORDER BY created_at DESC
      `).all(periodType, periodKey) as Array<{ user_id: string; rank: number }>;

      const priorRankMap = new Map<string, number>();
      for (const pr of priorRows) {
        if (!priorRankMap.has(pr.user_id)) {
          priorRankMap.set(pr.user_id, pr.rank);
        }
      }

      const stmt = db.prepare(`
        INSERT INTO leaderboard_snapshots (
          id, period_type, period_key, user_id, rank, score, previous_rank, verified_problems_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(period_type, period_key, user_id) DO UPDATE SET
          rank = excluded.rank,
          score = excluded.score,
          previous_rank = COALESCE(leaderboard_snapshots.previous_rank, excluded.previous_rank),
          verified_problems_count = excluded.verified_problems_count
      `);

      ranked.forEach((r, idx) => {
        const rank = idx + 1;
        const prevRank = priorRankMap.get(r.user_id) ?? null;
        stmt.run(
          `lbsn_${periodType}_${periodKey}_${r.user_id}`,
          periodType,
          periodKey,
          r.user_id,
          rank,
          r.overall_score,
          prevRank,
          r.verified_problems_count,
          nowIso
        );
      });
    };

    await withAuthoritativeTransaction(
      {
        operationType: 'custom',
        entityType: 'leaderboard-recalculation',
        entityId: `${keys.daily}:${keys.monthly}:${keys.all_time}`,
        payload: { action: 'recalculate-all', usersProcessed: users.length, periodKeys: keys },
        schemaVersion: 1
      },
      async (_client) => {},
      () => {
      for (const u of users) this.recalculateUserScoreInTransaction(db, u.id);
      ranked = db.prepare(`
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
      `).all() as Array<{ user_id: string; overall_score: number; verified_problems_count: number }>;
      recordSnapshotBatch('daily', keys.daily);
      recordSnapshotBatch('monthly', keys.monthly);
      recordSnapshotBatch('all_time', keys.all_time);
    });

    this.invalidateCache();
    return { usersProcessed: users.length, calculatedAt: nowIso };
  }

  private getLatestSnapshotsForUsers(userIds: string[]): Map<string, PlatformStatSummary[]> {
    const result = new Map<string, PlatformStatSummary[]>();
    if (userIds.length === 0) return result;

    const db = getDb();
    const placeholders = userIds.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT
        pa.user_id,
        pa.platform,
        pa.username,
        pa.is_verified,
        COALESCE(ss.total_solved, 0) as total_solved,
        ss.rating,
        COALESCE(ss.current_streak, 0) as current_streak
      FROM platform_accounts pa
      LEFT JOIN stat_snapshots ss ON ss.id = (
        SELECT s2.id FROM stat_snapshots s2
        WHERE s2.platform_account_id = pa.id
        ORDER BY s2.recorded_at DESC
        LIMIT 1
      )
      WHERE pa.user_id IN (${placeholders})
        AND pa.connection_status != 'disconnected'
        AND pa.is_verified = 1
        AND pa.platform IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder')
    `).all(...userIds) as Array<{
      user_id: string;
      platform: LeaderboardPlatform;
      username: string;
      is_verified: number;
      total_solved: number;
      rating: number | null;
      current_streak: number;
    }>;

    for (const r of rows) {
      const list = result.get(r.user_id) || [];
      list.push({
        platform: r.platform,
        username: r.username,
        is_verified: Boolean(r.is_verified),
        total_solved: r.total_solved,
        rating: r.rating,
        current_streak: r.current_streak
      });
      result.set(r.user_id, list);
    }
    return result;
  }

  private getRankChangesForUsers(userIds: string[]): Map<string, { previous_rank: number | null; rank_change: number | null }> {
    const map = new Map<string, { previous_rank: number | null; rank_change: number | null }>();
    if (userIds.length === 0) return map;

    const db = getDb();
    const keys = getPeriodKeys();
    const placeholders = userIds.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT user_id, rank, previous_rank
      FROM leaderboard_snapshots
      WHERE period_type = 'daily' AND period_key = ? AND user_id IN (${placeholders})
    `).all(keys.daily, ...userIds) as Array<{ user_id: string; rank: number; previous_rank: number | null }>;

    for (const r of rows) {
      map.set(r.user_id, {
        previous_rank: r.previous_rank,
        rank_change: r.previous_rank !== null ? r.previous_rank - r.rank : null
      });
    }
    return map;
  }

  getOverview(viewerUserId?: string | null) {
    this.ensureInitialized();
    const cacheKey = `overview:${viewerUserId || 'anon'}`;
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    const db = getDb();
    const totals = db.prepare(`
      SELECT
        COUNT(*) as total_ranked_developers,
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
    `).get() as {
      total_ranked_developers: number;
      total_verified_problems: number;
      last_calculated_at: string | null;
    };

    const countries = db.prepare(`
      SELECT DISTINCT u.country
      FROM users u
      JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.country IS NOT NULL AND TRIM(u.country) != '' AND ls.verified_problems_count > 0
      ORDER BY u.country ASC
    `).all() as Array<{ country: string }>;

    const colleges = db.prepare(`
      SELECT DISTINCT u.college
      FROM users u
      JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.college IS NOT NULL AND TRIM(u.college) != '' AND ls.verified_problems_count > 0
      ORDER BY u.college ASC
    `).all() as Array<{ college: string }>;

    let currentUserRank: number | null = null;
    let currentUserPreviousRank: number | null = null;
    if (viewerUserId) {
      const me = this.getMyRanking(viewerUserId);
      currentUserRank = me.global_rank;
      currentUserPreviousRank = me.previous_rank;
    }

    return this.setCached(cacheKey, {
      total_ranked_developers: totals?.total_ranked_developers || 0,
      total_verified_problems: totals?.total_verified_problems || 0,
      current_user_rank: currentUserRank,
      current_user_previous_rank: currentUserPreviousRank,
      last_calculated_at: totals?.last_calculated_at || null,
      filters: {
        countries: countries.map((c) => c.country),
        colleges: colleges.map((c) => c.college),
        platforms: SUPPORTED_PLATFORMS
      }
    });
  }

  getRankings(opts: LeaderboardQueryOptions) {
    this.ensureInitialized();
    const page = Math.max(1, Number(opts.page || 1));
    const limit = Math.min(50, Math.max(1, Number(opts.limit || 20)));
    const offset = (page - 1) * limit;

    const cacheKey = JSON.stringify({ ...opts, page, limit });
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    const db = getDb();
    const where: string[] = [
      "COALESCE(u.status, 'active') = 'active'",
      "COALESCE(u.is_public, 1) = 1",
      "COALESCE(lp.visibility, 'public') = 'public'",
      "COALESCE(lp.show_in_global, 1) = 1"
    ];
    const params: any[] = [];

    if (opts.verifiedOnly !== false) {
      where.push(`EXISTS (
        SELECT 1 FROM platform_accounts pa
        WHERE pa.user_id = u.id AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
      )`);
    }

    if (opts.platform && opts.platform !== 'all') {
      where.push(`EXISTS (
        SELECT 1 FROM platform_accounts pa
        WHERE pa.user_id = u.id AND pa.platform = ? AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
      )`);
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

    if (opts.minProblems && opts.minProblems > 0) {
      where.push('ls.verified_problems_count >= ?');
      params.push(opts.minProblems);
    } else {
      where.push('ls.verified_problems_count > 0');
    }

    if (opts.search && opts.search.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      where.push('(LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.username, \'\')) LIKE ? OR LOWER(COALESCE(u.college, \'\')) LIKE ?)');
      params.push(q, q, q);
    }

    if (opts.category === 'friends') {
      if (!opts.viewerUserId) {
        return { items: [], pagination: { page, limit, total: 0, totalPages: 0 }, podium: [] };
      }
      where.push(`(u.id = ? OR EXISTS (
        SELECT 1 FROM leaderboard_follows lf
        WHERE lf.follower_user_id = ? AND lf.followed_user_id = u.id
      ))`);
      params.push(opts.viewerUserId, opts.viewerUserId);
    }

    if (opts.category === 'monthly' || opts.period === 'monthly') {
      where.push('ls.monthly_problems_count > 0');
    } else if (opts.period === 'weekly') {
      where.push('ls.weekly_problems_count > 0');
    }

    let orderBy = 'ls.overall_score DESC, ls.verified_problems_count DESC, ls.contest_score DESC, ls.current_streak DESC, u.created_at ASC';
    if (opts.category === 'monthly') {
      orderBy = 'ls.monthly_problems_count DESC, ls.overall_score DESC, ls.current_streak DESC, u.created_at ASC';
    } else if (opts.category === 'streaks') {
      orderBy = 'ls.current_streak DESC, ls.longest_streak DESC, ls.active_days DESC, ls.overall_score DESC, u.created_at ASC';
    } else if (opts.category === 'problems') {
      orderBy = 'ls.verified_problems_count DESC, ls.difficulty_score DESC, ls.overall_score DESC, u.created_at ASC';
    } else if (opts.category === 'contests') {
      orderBy = 'ls.contest_score DESC, ls.overall_score DESC, ls.verified_problems_count DESC, u.created_at ASC';
    } else if (opts.category === 'improved') {
      orderBy = 'ls.improvement_score DESC, ls.overall_score DESC, ls.verified_problems_count DESC, u.created_at ASC';
    } else if (opts.period === 'weekly') {
      orderBy = 'ls.weekly_problems_count DESC, ls.overall_score DESC, u.created_at ASC';
    }

    const whereSql = where.join(' AND ');
    const countRow = db.prepare(`
      SELECT COUNT(*) as total
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE ${whereSql}
    `).get(...params) as { total: number };

    const total = countRow?.total || 0;
    const totalPages = Math.ceil(total / limit);

    const rows = db.prepare(`
      SELECT
        u.id as user_id,
        u.username,
        u.name,
        u.email,
        COALESCE(u.avatar_url, bu.image) as avatar_url,
        u.country,
        u.college,
        ls.overall_score,
        ls.problem_solving_score,
        ls.contest_score,
        ls.consistency_score,
        ls.difficulty_score,
        ls.improvement_score,
        ls.verified_problems_count,
        ls.monthly_problems_count,
        ls.weekly_problems_count,
        ls.current_streak,
        ls.longest_streak,
        ls.scoring_version,
        ls.calculated_at
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as any[];

    const userIds = rows.map((r) => r.user_id);
    const platformMap = this.getLatestSnapshotsForUsers(userIds);
    const rankChangeMap = this.getRankChangesForUsers(userIds);

    const followingSet = new Set<string>();
    if (opts.viewerUserId && userIds.length > 0) {
      const ph = userIds.map(() => '?').join(',');
      const fRows = db.prepare(`
        SELECT followed_user_id FROM leaderboard_follows
        WHERE follower_user_id = ? AND followed_user_id IN (${ph})
      `).all(opts.viewerUserId, ...userIds) as Array<{ followed_user_id: string }>;
      for (const f of fRows) followingSet.add(f.followed_user_id);
    }

    const items: LeaderboardEntry[] = rows.map((r, idx) => {
      const rank = offset + idx + 1;
      const rc = rankChangeMap.get(r.user_id);
      const platforms = platformMap.get(r.user_id) || [];
      return {
        rank,
        previous_rank: rc?.previous_rank ?? null,
        rank_change: rc?.rank_change ?? null,
        user_id: r.user_id,
        username: derivePublicHandle({ username: r.username, name: r.name, email: r.email, id: r.user_id }),
        display_name: r.name || 'Developer',
        avatar_url: r.avatar_url || null,
        country: r.country || null,
        college: r.college || null,
        is_verified: platforms.some((p) => p.is_verified),
        is_current_user: Boolean(opts.viewerUserId && opts.viewerUserId === r.user_id),
        is_following: followingSet.has(r.user_id),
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
        platforms
      };
    });

    const podium = page === 1 ? items.slice(0, 3) : [];
    return this.setCached(cacheKey, {
      items,
      podium,
      pagination: { page, limit, total, totalPages }
    });
  }

  getMyRanking(userId: string) {
    this.ensureInitialized();
    const db = getDb();

    const userRow = db.prepare(`
      SELECT u.id, u.username, u.name, u.email, u.country, u.college, u.is_public,
             COALESCE(u.avatar_url, bu.image) as avatar_url,
             COALESCE(lp.visibility, 'public') as visibility,
             COALESCE(lp.show_in_global, 1) as show_in_global,
             COALESCE(lp.show_in_college, 1) as show_in_college
      FROM users u
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = u.id
      WHERE u.id = ?
    `).get(userId) as any;

    const scoreRow = db.prepare('SELECT * FROM leaderboard_scores WHERE user_id = ?').get(userId) as any;
    const platforms = this.getLatestSnapshotsForUsers([userId]).get(userId) || [];

    const isPublic = userRow && userRow.is_public !== 0 && userRow.visibility === 'public' && userRow.show_in_global !== 0;
    const isVerified = platforms.length > 0;
    const hasProblems = (scoreRow?.verified_problems_count || 0) > 0;

    let unrankedReason: string | null = null;
    let nextStep: string | null = null;

    if (!isVerified) {
      unrankedReason = 'No verified coding platforms linked yet. Only verified platform accounts count toward the leaderboard.';
      nextStep = 'Connect and verify at least one platform (LeetCode, CodeChef, Codeforces, GeeksforGeeks, or AtCoder).';
    } else if (!isPublic) {
      unrankedReason = 'Your leaderboard visibility is set to private.';
      nextStep = 'Enable public visibility in your leaderboard preferences to appear in rankings.';
    } else if (!hasProblems) {
      unrankedReason = 'Your verified accounts have 0 synced solved problems.';
      nextStep = 'Sync your connected platforms to calculate your normalized score.';
    }

    let globalRank: number | null = null;
    let countryRank: number | null = null;
    let collegeRank: number | null = null;

    if (!unrankedReason && scoreRow) {
      const gCount = db.prepare(`
        SELECT COUNT(*) as ahead
        FROM leaderboard_scores ls
        JOIN users u ON u.id = ls.user_id
        LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
        WHERE COALESCE(u.status, 'active') = 'active'
          AND COALESCE(u.is_public, 1) = 1
          AND COALESCE(lp.visibility, 'public') = 'public'
          AND COALESCE(lp.show_in_global, 1) = 1
          AND ls.verified_problems_count > 0
          AND (
            ls.overall_score > ?
            OR (ls.overall_score = ? AND ls.verified_problems_count > ?)
            OR (ls.overall_score = ? AND ls.verified_problems_count = ? AND ls.contest_score > ?)
          )
      `).get(
        scoreRow.overall_score,
        scoreRow.overall_score,
        scoreRow.verified_problems_count,
        scoreRow.overall_score,
        scoreRow.verified_problems_count,
        scoreRow.contest_score
      ) as { ahead: number };
      globalRank = (gCount?.ahead || 0) + 1;

      if (userRow?.country) {
        const cCount = db.prepare(`
          SELECT COUNT(*) as ahead
          FROM leaderboard_scores ls
          JOIN users u ON u.id = ls.user_id
          LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
          WHERE COALESCE(u.status, 'active') = 'active'
            AND COALESCE(u.is_public, 1) = 1
            AND COALESCE(lp.visibility, 'public') = 'public'
            AND ls.verified_problems_count > 0
            AND LOWER(TRIM(u.country)) = LOWER(TRIM(?))
            AND ls.overall_score > ?
        `).get(userRow.country, scoreRow.overall_score) as { ahead: number };
        countryRank = (cCount?.ahead || 0) + 1;
      }

      if (userRow?.college) {
        const colCount = db.prepare(`
          SELECT COUNT(*) as ahead
          FROM leaderboard_scores ls
          JOIN users u ON u.id = ls.user_id
          LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
          WHERE COALESCE(u.status, 'active') = 'active'
            AND COALESCE(u.is_public, 1) = 1
            AND COALESCE(lp.visibility, 'public') = 'public'
            AND COALESCE(lp.show_in_college, 1) = 1
            AND ls.verified_problems_count > 0
            AND LOWER(TRIM(u.college)) = LOWER(TRIM(?))
            AND ls.overall_score > ?
        `).get(userRow.college, scoreRow.overall_score) as { ahead: number };
        collegeRank = (colCount?.ahead || 0) + 1;
      }
    }

    const rc = this.getRankChangesForUsers([userId]).get(userId);
    const username = userRow
      ? derivePublicHandle({ username: userRow.username, name: userRow.name, email: userRow.email, id: userId })
      : 'developer';

    return {
      ranked: !unrankedReason,
      unranked_reason: unrankedReason,
      next_step: nextStep,
      user_id: userId,
      username,
      display_name: userRow?.name || 'Developer',
      avatar_url: userRow?.avatar_url || null,
      country: userRow?.country || null,
      college: userRow?.college || null,
      visibility: userRow?.visibility || 'public',
      show_in_global: userRow ? userRow.show_in_global !== 0 : true,
      show_in_college: userRow ? userRow.show_in_college !== 0 : true,
      global_rank: globalRank,
      country_rank: countryRank,
      college_rank: collegeRank,
      previous_rank: rc?.previous_rank ?? null,
      rank_change: rc?.rank_change ?? null,
      overall_score: scoreRow?.overall_score ?? 0,
      problem_solving_score: scoreRow?.problem_solving_score ?? 0,
      contest_score: scoreRow?.contest_score ?? 0,
      consistency_score: scoreRow?.consistency_score ?? 0,
      difficulty_score: scoreRow?.difficulty_score ?? 0,
      improvement_score: scoreRow?.improvement_score ?? 0,
      verified_problems_count: scoreRow?.verified_problems_count ?? 0,
      current_streak: scoreRow?.current_streak ?? 0,
      longest_streak: scoreRow?.longest_streak ?? 0,
      scoring_version: scoreRow?.scoring_version ?? 'v1.0',
      platforms
    };
  }

  private findUserByHandle(handle: string): any | null {
    const db = getDb();
    const clean = handle.trim().replace(/^@+/, '').toLowerCase();
    const candidates = db.prepare(`
      SELECT u.id, u.username, u.name, u.email, u.headline, u.country, u.college, u.is_public, u.status,
             COALESCE(u.avatar_url, bu.image) as avatar_url,
             COALESCE(lp.visibility, 'public') as visibility
      FROM users u
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = u.id
      WHERE COALESCE(u.status, 'active') = 'active'
    `).all() as any[];

    return (
      candidates.find(
        (c) =>
          derivePublicHandle({ username: c.username, name: c.name, email: c.email, id: c.id }).toLowerCase() === clean ||
          c.id.toLowerCase() === clean
      ) || null
    );
  }

  getDeveloperDetail(handle: string, viewerUserId?: string | null) {
    this.ensureInitialized();
    const target = this.findUserByHandle(handle);
    if (!target) return null;

    const isOwner = Boolean(viewerUserId && viewerUserId === target.id);
    if (!isOwner && (target.is_public === 0 || target.visibility === 'private')) {
      return null;
    }

    const db = getDb();
    const score = db.prepare('SELECT * FROM leaderboard_scores WHERE user_id = ?').get(target.id) as any;
    const platforms = this.getLatestSnapshotsForUsers([target.id]).get(target.id) || [];
    const rc = this.getRankChangesForUsers([target.id]).get(target.id);

    let isFollowing = false;
    if (viewerUserId && viewerUserId !== target.id) {
      const f = db
        .prepare('SELECT id FROM leaderboard_follows WHERE follower_user_id = ? AND followed_user_id = ?')
        .get(viewerUserId, target.id);
      isFollowing = Boolean(f);
    }

    const myRank = this.getMyRanking(target.id);

    return {
      user_id: target.id,
      username: derivePublicHandle({ username: target.username, name: target.name, email: target.email, id: target.id }),
      display_name: target.name || 'Developer',
      headline: target.headline || null,
      avatar_url: target.avatar_url || null,
      country: target.country || null,
      college: target.college || null,
      global_rank: myRank.global_rank,
      country_rank: myRank.country_rank,
      college_rank: myRank.college_rank,
      previous_rank: rc?.previous_rank ?? null,
      rank_change: rc?.rank_change ?? null,
      is_following: isFollowing,
      is_current_user: isOwner,
      overall_score: score?.overall_score ?? 0,
      problem_solving_score: score?.problem_solving_score ?? 0,
      contest_score: score?.contest_score ?? 0,
      consistency_score: score?.consistency_score ?? 0,
      difficulty_score: score?.difficulty_score ?? 0,
      improvement_score: score?.improvement_score ?? 0,
      verified_problems_count: score?.verified_problems_count ?? 0,
      current_streak: score?.current_streak ?? 0,
      longest_streak: score?.longest_streak ?? 0,
      scoring_version: score?.scoring_version ?? 'v1.0',
      calculated_at: score?.calculated_at ?? null,
      platforms
    };
  }

  getRankingHistory(handle: string, range: '7d' | '30d' | '90d' | 'all' = '30d', viewerUserId?: string | null) {
    const target = this.findUserByHandle(handle);
    if (!target) return null;

    const isOwner = Boolean(viewerUserId && viewerUserId === target.id);
    if (!isOwner && (target.is_public === 0 || target.visibility === 'private')) {
      return null;
    }

    const db = getDb();
    let cutoffIso: string | null = null;
    const now = Date.now();
    if (range === '7d') cutoffIso = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
    else if (range === '30d') cutoffIso = new Date(now - 30 * 86400000).toISOString().slice(0, 10);
    else if (range === '90d') cutoffIso = new Date(now - 90 * 86400000).toISOString().slice(0, 10);

    const rows = (cutoffIso
      ? db.prepare(`
          SELECT period_key as date, rank, previous_rank, score, verified_problems_count, created_at
          FROM leaderboard_snapshots
          WHERE user_id = ? AND period_type = 'daily' AND period_key >= ?
          ORDER BY period_key ASC
        `).all(target.id, cutoffIso)
      : db.prepare(`
          SELECT period_key as date, rank, previous_rank, score, verified_problems_count, created_at
          FROM leaderboard_snapshots
          WHERE user_id = ? AND period_type = 'daily'
          ORDER BY period_key ASC
        `).all(target.id)) as Array<{
      date: string;
      rank: number;
      previous_rank: number | null;
      score: number;
      verified_problems_count: number;
      created_at: string;
    }>;

    const currentRank = rows.length > 0 ? rows[rows.length - 1].rank : null;
    const previousRank = rows.length > 1 ? rows[rows.length - 2].rank : rows[0]?.previous_rank ?? null;
    const highestRank = rows.length > 0 ? Math.min(...rows.map((r) => r.rank)) : null;

    return {
      username: derivePublicHandle({ username: target.username, name: target.name, email: target.email, id: target.id }),
      range,
      current_rank: currentRank,
      previous_rank: previousRank,
      highest_rank: highestRank,
      history: rows
    };
  }

  async followDeveloper(followerUserId: string, handle: string): Promise<{ followed: boolean; username: string }> {
    const target = this.findUserByHandle(handle);
    if (!target) {
      throw new Error('Developer not found.');
    }
    if (target.id === followerUserId) {
      throw new Error('You cannot follow yourself.');
    }
    if (target.is_public === 0 || target.visibility === 'private') {
      throw new Error('Cannot follow a private profile.');
    }

    const db = getDb();
    const followId = crypto.randomUUID();
    const now = new Date().toISOString();
    await withAuthoritativeTransaction(
      {
        operationType: 'insert',
        entityType: 'leaderboard-follow',
        entityId: `${followerUserId}:${target.id}`,
        payload: { followerUserId, followedUserId: target.id, action: 'follow' },
        schemaVersion: 1
      },
      async (client) => {
        await client.query(
          `INSERT INTO leaderboard_follows (id, follower_id, following_id, created_at)
           VALUES ($1, $2, $3, $4) ON CONFLICT (follower_id, following_id) DO NOTHING`,
          [followId, followerUserId, target.id, now]
        );
      },
      () => db.prepare(`
        INSERT INTO leaderboard_follows (id, follower_user_id, followed_user_id, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(follower_user_id, followed_user_id) DO NOTHING
      `).run(followId, followerUserId, target.id, now)
    );

    this.invalidateCache();
    return {
      followed: true,
      username: derivePublicHandle({ username: target.username, name: target.name, email: target.email, id: target.id })
    };
  }

  async unfollowDeveloper(followerUserId: string, handle: string): Promise<{ followed: boolean }> {
    const target = this.findUserByHandle(handle);
    if (!target) return { followed: false };

    const db = getDb();
    await withAuthoritativeTransaction(
      {
        operationType: 'delete',
        entityType: 'leaderboard-follow',
        entityId: `${followerUserId}:${target.id}`,
        payload: { followerUserId, followedUserId: target.id, action: 'unfollow' },
        schemaVersion: 1
      },
      async (client) => {
        await client.query('DELETE FROM leaderboard_follows WHERE follower_id = $1 AND following_id = $2', [
          followerUserId,
          target.id
        ]);
      },
      () => db.prepare('DELETE FROM leaderboard_follows WHERE follower_user_id = ? AND followed_user_id = ?')
        .run(followerUserId, target.id)
    );

    this.invalidateCache();
    return { followed: false };
  }

  async updatePreferences(
    userId: string,
    updates: {
      country?: string | null;
      college?: string | null;
      username?: string | null;
      visibility?: 'public' | 'private';
      show_in_global?: boolean;
      show_in_college?: boolean;
    }
  ) {
    const db = getDb();
    const now = new Date().toISOString();

    await withAuthoritativeTransaction(
      {
        operationType: 'update',
        entityType: 'leaderboard-preferences',
        entityId: userId,
        payload: { userId, fields: Object.keys(updates) },
        schemaVersion: 1
      },
      async (client) => {
        await client.query(
          `INSERT INTO leaderboard_preferences (id, user_id, is_opted_in, updated_at)
           VALUES ($1, $2, 1, $3) ON CONFLICT (user_id) DO UPDATE SET updated_at = EXCLUDED.updated_at`,
          [`lbpref_${userId}`, userId, now]
        );
      },
      () => {
    if (updates.country !== undefined || updates.college !== undefined || updates.username !== undefined || updates.visibility !== undefined) {
      const current = db.prepare('SELECT country, college, username, is_public FROM users WHERE id = ?').get(userId) as any;
      const nextCountry = updates.country !== undefined ? (updates.country?.trim() || null) : current?.country ?? null;
      const nextCollege = updates.college !== undefined ? (updates.college?.trim() || null) : current?.college ?? null;
      const nextUsername = updates.username !== undefined ? (updates.username?.trim() || null) : current?.username ?? null;
      const nextIsPublic = updates.visibility !== undefined ? (updates.visibility === 'public' ? 1 : 0) : (current?.is_public ?? 1);

      db.prepare(`
        UPDATE users SET country = ?, college = ?, username = ?, is_public = ?, updated_at = ?
        WHERE id = ?
      `).run(nextCountry, nextCollege, nextUsername, nextIsPublic, now, userId);
    }

    const existingPref = db.prepare('SELECT * FROM leaderboard_preferences WHERE user_id = ?').get(userId) as any;
    const visibility = updates.visibility ?? existingPref?.visibility ?? 'public';
    const showInGlobal = updates.show_in_global !== undefined ? (updates.show_in_global ? 1 : 0) : (existingPref?.show_in_global ?? 1);
    const showInCollege = updates.show_in_college !== undefined ? (updates.show_in_college ? 1 : 0) : (existingPref?.show_in_college ?? 1);

    db.prepare(`
      INSERT INTO leaderboard_preferences (user_id, visibility, show_in_global, show_in_college, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        visibility = excluded.visibility,
        show_in_global = excluded.show_in_global,
        show_in_college = excluded.show_in_college,
        updated_at = excluded.updated_at
    `).run(userId, visibility, showInGlobal, showInCollege, now);
    });

    this.invalidateCache();
    return this.getMyRanking(userId);
  }
}
