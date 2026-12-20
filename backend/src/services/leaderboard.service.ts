import crypto from 'crypto';
import type { PoolClient } from 'pg';
import { getDb } from '../db/database.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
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

  private async queryAll<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (isPostgresEnabled()) {
      let idx = 0;
      const pgSql = sql.replace(/\?/g, () => `$${++idx}`);
      const res = await postgresAdapter.query(pgSql, params);
      return res.rows as T[];
    }
    return getDb().prepare(sql).all(...(params as any[])) as T[];
  }

  private async queryOne<T = any>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    if (isPostgresEnabled()) {
      let idx = 0;
      const pgSql = sql.replace(/\?/g, () => `$${++idx}`);
      const res = await postgresAdapter.query(pgSql, params);
      return res.rows[0] as T | undefined;
    }
    return getDb().prepare(sql).get(...(params as any[])) as T | undefined;
  }

  /**
   * Ensures cold-start databases with existing verified accounts have initial
   * precomputed leaderboard_scores without recalculating on every request.
   */
  private async ensureInitialized(): Promise<void> {
    const row = await this.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM leaderboard_scores');
    if (row && Number(row.cnt) > 0) return;

    const verifiedExists = await this.queryOne<{ cnt: number }>(`
      SELECT COUNT(*) as cnt FROM platform_accounts
      WHERE is_verified = 1 AND connection_status != 'disconnected'
    `);

    if (verifiedExists && Number(verifiedExists.cnt) > 0) {
      await this.recalculateAll();
    }
  }

  /**
   * Computes and persists leaderboard_scores for a single user from verified
   * platform accounts and snapshots.
   */
  async recalculateUserScore(userId: string): Promise<void> {
    const db = isPostgresEnabled() ? (null as any) : getDb();
    await withAuthoritativeTransaction(
      {
        operationType: 'update',
        entityType: 'leaderboard-score',
        entityId: userId,
        payload: { userId, action: 'recalculate-score' },
        schemaVersion: 1
      },
      async (client) => {
        await this.recalculateUserScoreInPg(client, userId);
      },
      () => this.recalculateUserScoreInTransaction(db, userId)
    );
  }

  private async recalculateUserScoreInPg(client: PoolClient, userId: string): Promise<void> {
    const now = new Date();
    const nowIso = now.toISOString();
    const periodKeys = getPeriodKeys(now);
    const monthPrefix = `${periodKeys.monthly}%`;
    const weekStartIso = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);

    const accounts = (await client.query(`
      SELECT id, platform, highest_rating, contest_count
      FROM platform_accounts
      WHERE user_id = $1 AND is_verified = 1 AND connection_status != 'disconnected'
        AND platform IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder')
    `, [userId])).rows as Array<{
      id: string;
      platform: LeaderboardPlatform;
      highest_rating: number | null;
      contest_count: number;
    }>;

    const platformInputs: PlatformSnapshotInput[] = [];

    for (const acc of accounts) {
      const snaps = (await client.query(`
        SELECT total_solved, easy_solved, medium_solved, hard_solved,
               rating, highest_rating, current_streak, longest_streak, active_days, contest_count
        FROM stat_snapshots
        WHERE platform_account_id = $1
        ORDER BY recorded_at DESC
        LIMIT 2
      `, [acc.id])).rows as any[];

      const latest = snaps[0];
      const prior = snaps[1];
      if (!latest) continue;

      platformInputs.push({
        platform: acc.platform,
        totalSolved: Number(latest.total_solved || 0),
        easySolved: Number(latest.easy_solved || 0),
        mediumSolved: Number(latest.medium_solved || 0),
        hardSolved: Number(latest.hard_solved || 0),
        rating: latest.rating !== null && latest.rating !== undefined ? Number(latest.rating) : null,
        highestRating: latest.highest_rating ?? acc.highest_rating,
        currentStreak: Number(latest.current_streak || 0),
        longestStreak: Number(latest.longest_streak || 0),
        activeDays: Number(latest.active_days || 0),
        contestCount: Number(latest.contest_count || acc.contest_count || 0),
        priorTotalSolved: prior ? Number(prior.total_solved) : null,
        priorRating: prior && prior.rating !== null ? Number(prior.rating) : null
      });
    }

    const dedupRow = (await client.query(`
      SELECT COUNT(DISTINCT LOWER(COALESCE(NULLIF(p.slug, ''), p.title))) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = $1 AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
    `, [userId])).rows[0] as { cnt: number };

    const monthlyAct = (await client.query(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = $1 AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date LIKE $2
    `, [userId, monthPrefix])).rows[0] as { cnt: number };

    const weeklyAct = (await client.query(`
      SELECT COALESCE(SUM(ar.problems_solved), 0) as cnt
      FROM activity_records ar
      JOIN platform_accounts pa ON pa.user_id = ar.user_id AND pa.platform = ar.platform
      WHERE ar.user_id = $1 AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND ar.activity_date >= $2
    `, [userId, weekStartIso])).rows[0] as { cnt: number };

    const monthlyProb = (await client.query(`
      SELECT COUNT(DISTINCT up.problem_id) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = $1 AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND up.solved_at::text LIKE $2
    `, [userId, monthPrefix])).rows[0] as { cnt: number };

    const weeklyProb = (await client.query(`
      SELECT COUNT(DISTINCT up.problem_id) as cnt
      FROM user_problems up
      JOIN problems p ON p.id = up.problem_id
      JOIN platform_accounts pa ON pa.user_id = up.user_id AND pa.platform = p.platform
      WHERE up.user_id = $1 AND pa.is_verified = 1 AND pa.connection_status != 'disconnected'
        AND up.solved_at >= $2
    `, [userId, weekStartIso])).rows[0] as { cnt: number };

    const scores = computeLeaderboardScores({
      platforms: platformInputs,
      deduplicatedProblemCount: Number(dedupRow?.cnt || 0),
      monthlySolvedCount: Math.max(Number(monthlyAct?.cnt || 0), Number(monthlyProb?.cnt || 0)),
      weeklySolvedCount: Math.max(Number(weeklyAct?.cnt || 0), Number(weeklyProb?.cnt || 0))
    });

    await client.query(`
      INSERT INTO leaderboard_scores (
        id, user_id, overall_score, problem_solving_score, contest_score,
        consistency_score, difficulty_score, improvement_score,
        verified_problems_count, current_streak, longest_streak, active_days,
        contest_rating_norm, monthly_problems_count, weekly_problems_count,
        scoring_version, calculated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      ON CONFLICT(user_id) DO UPDATE SET
        overall_score = EXCLUDED.overall_score,
        problem_solving_score = EXCLUDED.problem_solving_score,
        contest_score = EXCLUDED.contest_score,
        consistency_score = EXCLUDED.consistency_score,
        difficulty_score = EXCLUDED.difficulty_score,
        improvement_score = EXCLUDED.improvement_score,
        verified_problems_count = EXCLUDED.verified_problems_count,
        current_streak = EXCLUDED.current_streak,
        longest_streak = EXCLUDED.longest_streak,
        active_days = EXCLUDED.active_days,
        contest_rating_norm = EXCLUDED.contest_rating_norm,
        monthly_problems_count = EXCLUDED.monthly_problems_count,
        weekly_problems_count = EXCLUDED.weekly_problems_count,
        scoring_version = EXCLUDED.scoring_version,
        calculated_at = EXCLUDED.calculated_at
    `, [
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
    ]);

    this.invalidateCache();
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
    const pgEnabled = isPostgresEnabled();
    const db = pgEnabled ? (null as any) : getDb();
    const users = await this.queryAll<{ id: string }>(`
      SELECT id FROM users WHERE COALESCE(status, 'active') = 'active'
    `);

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

    const recordSnapshotBatchPg = async (
      client: PoolClient,
      periodType: 'daily' | 'monthly' | 'all_time',
      periodKey: string
    ) => {
      const priorRows = (await client.query(`
        SELECT user_id, rank FROM leaderboard_snapshots
        WHERE period_type = $1 AND period_key != $2
        ORDER BY created_at DESC
      `, [periodType, periodKey])).rows as Array<{ user_id: string; rank: number }>;

      const priorRankMap = new Map<string, number>();
      for (const pr of priorRows) {
        if (!priorRankMap.has(pr.user_id)) {
          priorRankMap.set(pr.user_id, pr.rank);
        }
      }

      for (let idx = 0; idx < ranked.length; idx++) {
        const r = ranked[idx];
        const rank = idx + 1;
        const prevRank = priorRankMap.get(r.user_id) ?? null;
        await client.query(`
          INSERT INTO leaderboard_snapshots (
            id, period_type, period_key, user_id, rank, score, previous_rank, verified_problems_count, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT(period_type, period_key, user_id) DO UPDATE SET
            rank = EXCLUDED.rank,
            score = EXCLUDED.score,
            previous_rank = COALESCE(leaderboard_snapshots.previous_rank, EXCLUDED.previous_rank),
            verified_problems_count = EXCLUDED.verified_problems_count
        `, [
          `lbsn_${periodType}_${periodKey}_${r.user_id}`,
          periodType,
          periodKey,
          r.user_id,
          rank,
          r.overall_score,
          prevRank,
          r.verified_problems_count,
          nowIso
        ]);
      }
    };

    await withAuthoritativeTransaction(
      {
        operationType: 'custom',
        entityType: 'leaderboard-recalculation',
        entityId: `${keys.daily}:${keys.monthly}:${keys.all_time}`,
        payload: { action: 'recalculate-all', usersProcessed: users.length, periodKeys: keys },
        schemaVersion: 1
      },
      async (client) => {
        for (const u of users) await this.recalculateUserScoreInPg(client, u.id);
        ranked = (await client.query(`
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
        `)).rows as Array<{ user_id: string; overall_score: number; verified_problems_count: number }>;
        await recordSnapshotBatchPg(client, 'daily', keys.daily);
        await recordSnapshotBatchPg(client, 'monthly', keys.monthly);
        await recordSnapshotBatchPg(client, 'all_time', keys.all_time);
      },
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

  private async getLatestSnapshotsForUsers(userIds: string[]): Promise<Map<string, PlatformStatSummary[]>> {
    const result = new Map<string, PlatformStatSummary[]>();
    if (userIds.length === 0) return result;

    const placeholders = userIds.map(() => '?').join(',');
    const rows = await this.queryAll<{
      user_id: string;
      platform: LeaderboardPlatform;
      username: string;
      is_verified: number;
      total_solved: number;
      rating: number | null;
      current_streak: number;
    }>(`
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
    `, userIds);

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

  private async getRankChangesForUsers(userIds: string[]): Promise<Map<string, { previous_rank: number | null; rank_change: number | null }>> {
    const map = new Map<string, { previous_rank: number | null; rank_change: number | null }>();
    if (userIds.length === 0) return map;

    const keys = getPeriodKeys();
    const placeholders = userIds.map(() => '?').join(',');
    const rows = await this.queryAll<{ user_id: string; rank: number; previous_rank: number | null }>(`
      SELECT user_id, rank, previous_rank
      FROM leaderboard_snapshots
      WHERE period_type = 'daily' AND period_key = ? AND user_id IN (${placeholders})
    `, [keys.daily, ...userIds]);

    for (const r of rows) {
      map.set(r.user_id, {
        previous_rank: r.previous_rank,
        rank_change: r.previous_rank !== null ? r.previous_rank - r.rank : null
      });
    }
    return map;
  }

  async getOverview(viewerUserId?: string | null) {
    await this.ensureInitialized();
    const cacheKey = `overview:${viewerUserId || 'anon'}`;
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    const totals = await this.queryOne<{
      total_ranked_developers: number;
      total_verified_problems: number;
      last_calculated_at: string | null;
    }>(`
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
    `);

    const countries = await this.queryAll<{ country: string }>(`
      SELECT DISTINCT u.country
      FROM users u
      JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.country IS NOT NULL AND TRIM(u.country) != '' AND ls.verified_problems_count > 0
      ORDER BY u.country ASC
    `);

    const colleges = await this.queryAll<{ college: string }>(`
      SELECT DISTINCT u.college
      FROM users u
      JOIN leaderboard_scores ls ON ls.user_id = u.id
      WHERE u.college IS NOT NULL AND TRIM(u.college) != '' AND ls.verified_problems_count > 0
      ORDER BY u.college ASC
    `);

    let currentUserRank: number | null = null;
    let currentUserPreviousRank: number | null = null;
    if (viewerUserId) {
      const me = await this.getMyRanking(viewerUserId);
      currentUserRank = me.global_rank;
      currentUserPreviousRank = me.previous_rank;
    }

    return this.setCached(cacheKey, {
      total_ranked_developers: Number(totals?.total_ranked_developers || 0),
      total_verified_problems: Number(totals?.total_verified_problems || 0),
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

  async getRankings(opts: LeaderboardQueryOptions) {
    await this.ensureInitialized();
    const page = Math.max(1, Number(opts.page || 1));
    const limit = Math.min(50, Math.max(1, Number(opts.limit || 20)));
    const offset = (page - 1) * limit;

    const cacheKey = JSON.stringify({ ...opts, page, limit });
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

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
    const countRow = await this.queryOne<{ total: number }>(`
      SELECT COUNT(*) as total
      FROM leaderboard_scores ls
      JOIN users u ON u.id = ls.user_id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = ls.user_id
      WHERE ${whereSql}
    `, params);

    const total = Number(countRow?.total || 0);
    const totalPages = Math.ceil(total / limit);

    const rows = await this.queryAll<any>(`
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
    `, [...params, limit, offset]);

    const userIds = rows.map((r) => r.user_id);
    const platformMap = await this.getLatestSnapshotsForUsers(userIds);
    const rankChangeMap = await this.getRankChangesForUsers(userIds);

    const followingSet = new Set<string>();
    if (opts.viewerUserId && userIds.length > 0) {
      const ph = userIds.map(() => '?').join(',');
      const fRows = await this.queryAll<{ followed_user_id: string }>(`
        SELECT followed_user_id FROM leaderboard_follows
        WHERE follower_user_id = ? AND followed_user_id IN (${ph})
      `, [opts.viewerUserId, ...userIds]);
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

  async getMyRanking(userId: string) {
    await this.ensureInitialized();

    const userRow = await this.queryOne<any>(`
      SELECT u.id, u.username, u.name, u.email, u.country, u.college, u.is_public,
             COALESCE(u.avatar_url, bu.image) as avatar_url,
             COALESCE(lp.visibility, 'public') as visibility,
             COALESCE(lp.show_in_global, 1) as show_in_global,
             COALESCE(lp.show_in_college, 1) as show_in_college
      FROM users u
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = u.id
      WHERE u.id = ?
    `, [userId]);

    const scoreRow = await this.queryOne<any>('SELECT * FROM leaderboard_scores WHERE user_id = ?', [userId]);
    const platforms = (await this.getLatestSnapshotsForUsers([userId])).get(userId) || [];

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
      const gCount = await this.queryOne<{ ahead: number }>(`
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
      `, [
        scoreRow.overall_score,
        scoreRow.overall_score,
        scoreRow.verified_problems_count,
        scoreRow.overall_score,
        scoreRow.verified_problems_count,
        scoreRow.contest_score
      ]);
      globalRank = Number(gCount?.ahead || 0) + 1;

      if (userRow?.country) {
        const cCount = await this.queryOne<{ ahead: number }>(`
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
        `, [userRow.country, scoreRow.overall_score]);
        countryRank = Number(cCount?.ahead || 0) + 1;
      }

      if (userRow?.college) {
        const colCount = await this.queryOne<{ ahead: number }>(`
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
        `, [userRow.college, scoreRow.overall_score]);
        collegeRank = Number(colCount?.ahead || 0) + 1;
      }
    }

    const rc = (await this.getRankChangesForUsers([userId])).get(userId);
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

  private async findUserByHandle(handle: string): Promise<any | null> {
    const clean = handle.trim().replace(/^@+/, '').toLowerCase();
    const candidates = await this.queryAll<any>(`
      SELECT u.id, u.username, u.name, u.email, u.headline, u.country, u.college, u.is_public, u.status,
             COALESCE(u.avatar_url, bu.image) as avatar_url,
             COALESCE(lp.visibility, 'public') as visibility
      FROM users u
      LEFT JOIN "user" bu ON bu.id = u.id
      LEFT JOIN leaderboard_preferences lp ON lp.user_id = u.id
      WHERE COALESCE(u.status, 'active') = 'active'
    `);

    return (
      candidates.find(
        (c) =>
          derivePublicHandle({ username: c.username, name: c.name, email: c.email, id: c.id }).toLowerCase() === clean ||
          c.id.toLowerCase() === clean
      ) || null
    );
  }

  async getDeveloperDetail(handle: string, viewerUserId?: string | null) {
    await this.ensureInitialized();
    const target = await this.findUserByHandle(handle);
    if (!target) return null;

    const isOwner = Boolean(viewerUserId && viewerUserId === target.id);
    if (!isOwner && (target.is_public === 0 || target.visibility === 'private')) {
      return null;
    }

    const score = await this.queryOne<any>('SELECT * FROM leaderboard_scores WHERE user_id = ?', [target.id]);
    const platforms = (await this.getLatestSnapshotsForUsers([target.id])).get(target.id) || [];
    const rc = (await this.getRankChangesForUsers([target.id])).get(target.id);

    let isFollowing = false;
    if (viewerUserId && viewerUserId !== target.id) {
      const f = await this.queryOne(
        'SELECT id FROM leaderboard_follows WHERE follower_user_id = ? AND followed_user_id = ?',
        [viewerUserId, target.id]
      );
      isFollowing = Boolean(f);
    }

    const myRank = await this.getMyRanking(target.id);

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

  async getRankingHistory(handle: string, range: '7d' | '30d' | '90d' | 'all' = '30d', viewerUserId?: string | null) {
    const target = await this.findUserByHandle(handle);
    if (!target) return null;

    const isOwner = Boolean(viewerUserId && viewerUserId === target.id);
    if (!isOwner && (target.is_public === 0 || target.visibility === 'private')) {
      return null;
    }

    let cutoffIso: string | null = null;
    const now = Date.now();
    if (range === '7d') cutoffIso = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
    else if (range === '30d') cutoffIso = new Date(now - 30 * 86400000).toISOString().slice(0, 10);
    else if (range === '90d') cutoffIso = new Date(now - 90 * 86400000).toISOString().slice(0, 10);

    const rows = await (cutoffIso
      ? this.queryAll<{
          date: string;
          rank: number;
          previous_rank: number | null;
          score: number;
          verified_problems_count: number;
          created_at: string;
        }>(`
          SELECT period_key as date, rank, previous_rank, score, verified_problems_count, created_at
          FROM leaderboard_snapshots
          WHERE user_id = ? AND period_type = 'daily' AND period_key >= ?
          ORDER BY period_key ASC
        `, [target.id, cutoffIso])
      : this.queryAll<{
          date: string;
          rank: number;
          previous_rank: number | null;
          score: number;
          verified_problems_count: number;
          created_at: string;
        }>(`
          SELECT period_key as date, rank, previous_rank, score, verified_problems_count, created_at
          FROM leaderboard_snapshots
          WHERE user_id = ? AND period_type = 'daily'
          ORDER BY period_key ASC
        `, [target.id]));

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
    const target = await this.findUserByHandle(handle);
    if (!target) {
      throw new Error('Developer not found.');
    }
    if (target.id === followerUserId) {
      throw new Error('You cannot follow yourself.');
    }
    if (target.is_public === 0 || target.visibility === 'private') {
      throw new Error('Cannot follow a private profile.');
    }

    const db = isPostgresEnabled() ? (null as any) : getDb();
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
          `INSERT INTO leaderboard_follows (id, follower_id, following_id, follower_user_id, followed_user_id, created_at)
           VALUES ($1, $2, $3, $2, $3, $4) ON CONFLICT (follower_id, following_id) DO NOTHING`,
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
    const target = await this.findUserByHandle(handle);
    if (!target) return { followed: false };

    const db = isPostgresEnabled() ? (null as any) : getDb();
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
    const db = isPostgresEnabled() ? (null as any) : getDb();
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
        if (updates.country !== undefined || updates.college !== undefined || updates.username !== undefined || updates.visibility !== undefined) {
          const current = (await client.query('SELECT country, college, username, is_public FROM users WHERE id = $1', [userId])).rows[0] as any;
          const nextCountry = updates.country !== undefined ? (updates.country?.trim() || null) : current?.country ?? null;
          const nextCollege = updates.college !== undefined ? (updates.college?.trim() || null) : current?.college ?? null;
          const nextUsername = updates.username !== undefined ? (updates.username?.trim() || null) : current?.username ?? null;
          const nextIsPublic = updates.visibility !== undefined ? (updates.visibility === 'public' ? 1 : 0) : (current?.is_public ?? 1);

          await client.query(
            `UPDATE users SET country = $1, college = $2, username = $3, is_public = $4, updated_at = $5 WHERE id = $6`,
            [nextCountry, nextCollege, nextUsername, nextIsPublic, now, userId]
          );
        }

        const existingPref = (await client.query('SELECT * FROM leaderboard_preferences WHERE user_id = $1', [userId])).rows[0] as any;
        const visibility = updates.visibility ?? existingPref?.visibility ?? 'public';
        const showInGlobal = updates.show_in_global !== undefined ? (updates.show_in_global ? 1 : 0) : (existingPref?.show_in_global ?? 1);
        const showInCollege = updates.show_in_college !== undefined ? (updates.show_in_college ? 1 : 0) : (existingPref?.show_in_college ?? 1);

        await client.query(
          `INSERT INTO leaderboard_preferences (id, user_id, is_opted_in, visibility, show_in_global, show_in_college, updated_at)
           VALUES ($1, $2, 1, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             visibility = EXCLUDED.visibility,
             show_in_global = EXCLUDED.show_in_global,
             show_in_college = EXCLUDED.show_in_college,
             updated_at = EXCLUDED.updated_at`,
          [`lbpref_${userId}`, userId, visibility, showInGlobal, showInCollege, now]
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
    return await this.getMyRanking(userId);
  }
}
