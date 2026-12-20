import { getDb } from '../db/database.js';
import { getCollector } from '../collectors/index.js';
import { PlatformType, PlatformAccount, NormalizedProfileData, StatSnapshot } from '../types/index.js';
import { LeaderboardService } from './leaderboard.service.js';
import crypto from 'crypto';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

const leaderboardService = new LeaderboardService();

export class SyncService {
  private static activeSyncLocks = new Set<string>();

  /**
   * Sync a single platform account for a user
   */
  async syncPlatform(userId: string, platform: PlatformType): Promise<{ success: boolean; error?: string; data?: NormalizedProfileData }> {
    const lockKey = `${userId}:${platform}`;
    if (SyncService.activeSyncLocks.has(lockKey)) {
      return { success: false, error: 'Sync already in progress for this platform' };
    }

    SyncService.activeSyncLocks.add(lockKey);
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const syncLogId = crypto.randomUUID();
    const startTime = new Date().toISOString();

    // Create in-progress sync log
    await withAuthoritativeTransaction(
      { operationType: 'insert', entityType: 'sync-log', entityId: syncLogId, payload: { userId, platform, syncLogId, status: 'in_progress' }, schemaVersion: 1 },
      async (client) => {
        await client.query(
          `INSERT INTO sync_logs (id, user_id, platform, status, started_at) VALUES ($1, $2, $3, 'in_progress', $4)`,
          [syncLogId, userId, platform, new Date().toISOString()]
        );
      },
      () => db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, started_at, records_processed)
      VALUES (?, ?, ?, 'in_progress', ?, 0)
    `).run(syncLogId, userId, platform, startTime));

    try {
      // Find platform account
      const account = isPostgresEnabled()
        ? (await postgresAdapter.query(
            'SELECT * FROM platform_accounts WHERE user_id = $1 AND platform = $2',
            [userId, platform]
          )).rows[0] as unknown as PlatformAccount | undefined
        : db.prepare(`
            SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?
          `).get(userId, platform) as PlatformAccount | undefined;

      if (!account) {
        throw new Error(`Platform account for ${platform} is not connected.`);
      }

      if (account.is_verified !== 1) {
        throw new Error(`Platform profile for ${platform} is not verified. Complete ownership verification before synchronizing.`);
      }

      await withAuthoritativeTransaction(
        { operationType: 'update', entityType: 'platform-sync-state', entityId: account.id, payload: { userId, platform, accountId: account.id, status: 'syncing' }, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE platform_accounts SET sync_status = 'syncing', updated_at = $1 WHERE id = $2`, [new Date().toISOString(), account.id]);
        },
        () => db.prepare(`
        UPDATE platform_accounts
        SET last_attempted_sync_at = ?, sync_status = 'syncing'
        WHERE id = ?
      `).run(startTime, account.id));

      const collector = getCollector(platform);
      const isIncremental = Boolean(account.sync_cursor);
      const profileData = await collector.fetchProfile(account.username, {
        syncCursor: account.sync_cursor || null
      });

      const prevSnapshot = db.prepare(`
        SELECT * FROM stat_snapshots
        WHERE platform_account_id = ?
        ORDER BY recorded_at DESC
        LIMIT 1
      `).get(account.id) as StatSnapshot | undefined;

      // Save everything in an atomic database transaction
      const now = new Date().toISOString();
      let recordsProcessed = 0;
      let syncLocalReadCache: () => void = () => {};
      try {
        await withAuthoritativeTransaction(
          {
            operationType: 'custom',
            entityType: 'platform-sync-batch',
            entityId: syncLogId,
            payload: {
              userId,
              platform,
              syncLogId,
              incremental: isIncremental,
              sourceCounts: {
                recentProblems: profileData.recent_problems.length,
                activities: profileData.activities.length,
                contests: profileData.contests.length,
                topics: profileData.topics ? Object.keys(profileData.topics).length : 0
              }
            },
            schemaVersion: 1
          },
          async (client) => {
            await client.query(
              `UPDATE platform_accounts SET sync_status = 'completed', last_synced_at = $1, updated_at = $2 WHERE id = $3`,
              [now, now, account.id]
            );
          },
          (syncLocalReadCache = () => {

        // 1. Save Recent Problems first so DB counts reflect new solves
        for (const p of profileData.recent_problems) {
          const problemId = `${platform}_${p.external_id}`;
          db.prepare(`
            INSERT INTO problems (id, platform, external_problem_id, title, slug, url, difficulty, topic, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(platform, external_problem_id) DO UPDATE SET
              title = excluded.title,
              slug = excluded.slug,
              url = excluded.url,
              difficulty = excluded.difficulty,
              topic = COALESCE(excluded.topic, problems.topic)
          `).run(problemId, platform, p.external_id, p.title, p.slug || null, p.url || null, p.difficulty, p.topic || null, now);

          const userProblemId = `${userId}_${problemId}`;
          db.prepare(`
            INSERT INTO user_problems (id, user_id, problem_id, solved_at, first_seen_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id, problem_id) DO NOTHING
          `).run(userProblemId, userId, problemId, p.solved_at, now);
          recordsProcessed++;
        }

        // Compute effective totals when incremental sync is used
        let effectiveTotalSolved = profileData.total_solved;
        let effectiveEasy = profileData.easy_solved;
        let effectiveMedium = profileData.medium_solved;
        let effectiveHard = profileData.hard_solved;
        let effectiveTotalSubmissions = profileData.total_submissions;
        let effectiveAcceptedSubmissions = profileData.accepted_submissions ?? 0;

        if (isIncremental && prevSnapshot) {
          const dbCountRow = db.prepare(`
            SELECT COUNT(*) as cnt FROM user_problems up
            JOIN problems p ON p.id = up.problem_id
            WHERE up.user_id = ? AND p.platform = ?
          `).get(userId, platform) as { cnt: number };

          effectiveTotalSolved = Math.max(
            profileData.total_solved,
            dbCountRow?.cnt || 0,
            prevSnapshot.total_solved || 0
          );
          effectiveEasy = (prevSnapshot.easy_solved || 0) + profileData.easy_solved;
          effectiveMedium = (prevSnapshot.medium_solved || 0) + profileData.medium_solved;
          effectiveHard = (prevSnapshot.hard_solved || 0) + profileData.hard_solved;
          effectiveTotalSubmissions = (prevSnapshot.total_submissions || 0) + profileData.total_submissions;
          effectiveAcceptedSubmissions = (prevSnapshot.accepted_submissions || 0) + (profileData.accepted_submissions || 0);
        }

        const effectiveAccuracy = effectiveTotalSubmissions > 0
          ? Math.round((effectiveAcceptedSubmissions / effectiveTotalSubmissions) * 1000) / 10
          : (profileData.accuracy ?? prevSnapshot?.accuracy ?? null);

        const effectiveRating = profileData.rating ?? prevSnapshot?.rating ?? null;
        const effectiveHighestRating = profileData.highest_rating ?? account.highest_rating ?? prevSnapshot?.highest_rating ?? null;
        const effectiveContestCount = Math.max(profileData.contest_count ?? profileData.contests.length, account.contest_count ?? 0);

        // 2. Update platform account
        db.prepare(`
          UPDATE platform_accounts
          SET connection_status = 'connected',
              last_synced_at = ?,
              last_error = NULL,
              highest_rating = COALESCE(?, highest_rating),
              current_rank = COALESCE(?, current_rank),
              max_rank = COALESCE(?, max_rank),
              rating_color = COALESCE(?, rating_color),
              contest_count = ?,
              accepted_submissions = ?,
              sync_cursor = COALESCE(?, sync_cursor),
              sync_status = 'synced',
              data_completeness = ?,
              updated_at = ?
          WHERE id = ?
        `).run(
          now,
          effectiveHighestRating,
          profileData.current_rank ?? null,
          profileData.max_rank ?? null,
          profileData.rating_color ?? null,
          effectiveContestCount,
          effectiveAcceptedSubmissions,
          profileData.sync_cursor ?? null,
          profileData.data_completeness ? JSON.stringify(profileData.data_completeness) : null,
          now,
          account.id
        );

        // 3. Create Stat Snapshot (Mandatory historical record)
        const snapshotId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO stat_snapshots (
            id, platform_account_id, user_id, platform,
            total_solved, easy_solved, medium_solved, hard_solved,
            rating, highest_rating, rank, accepted_submissions, contest_count, accuracy,
            verdict_distribution, language_distribution,
            current_streak, longest_streak,
            total_submissions, active_days, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          snapshotId, account.id, userId, platform,
          effectiveTotalSolved,
          effectiveEasy,
          effectiveMedium,
          effectiveHard,
          effectiveRating,
          effectiveHighestRating,
          profileData.rank,
          effectiveAcceptedSubmissions,
          effectiveContestCount,
          effectiveAccuracy,
          profileData.verdict_distribution ? JSON.stringify(profileData.verdict_distribution) : null,
          profileData.language_distribution ? JSON.stringify(profileData.language_distribution) : null,
          profileData.current_streak,
          Math.max(profileData.longest_streak, prevSnapshot?.longest_streak || 0),
          effectiveTotalSubmissions,
          Math.max(profileData.active_days, prevSnapshot?.active_days || 0),
          now
        );
        recordsProcessed++;

        // 4. Save Activities
        for (const act of profileData.activities) {
          const actId = `${userId}_${platform}_${act.activity_date}`;
          db.prepare(`
            INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved, submissions, rating_change, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, platform, activity_date) DO UPDATE SET
              problems_solved = MAX(activity_records.problems_solved, excluded.problems_solved),
              submissions = MAX(activity_records.submissions, excluded.submissions),
              rating_change = COALESCE(excluded.rating_change, activity_records.rating_change)
          `).run(
            actId, userId, platform, act.activity_date,
            act.problems_solved,
            act.submissions,
            act.rating_change || 0,
            act.metadata ? JSON.stringify(act.metadata) : null
          );
          recordsProcessed++;
        }

        // 5. Save Contests
        for (const c of profileData.contests) {
          const contestId = `${platform}_${c.external_contest_id}`;
          db.prepare(`
            INSERT INTO contests (id, platform, external_contest_id, name, contest_date, url)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(platform, external_contest_id) DO UPDATE SET
              name = excluded.name,
              contest_date = excluded.contest_date,
              url = excluded.url
          `).run(contestId, platform, c.external_contest_id, c.name, c.contest_date, c.url || null);

          const contestResultId = `${userId}_${contestId}`;
          db.prepare(`
            INSERT INTO contest_results (
              id, user_id, contest_id, rank, problems_solved,
              rating_before, rating_after, rating_change, performance, recorded_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, contest_id) DO UPDATE SET
              rank = excluded.rank,
              problems_solved = excluded.problems_solved,
              rating_before = excluded.rating_before,
              rating_after = excluded.rating_after,
              rating_change = excluded.rating_change,
              performance = COALESCE(excluded.performance, contest_results.performance)
          `).run(
            contestResultId, userId, contestId,
            c.rank ?? null,
            c.problems_solved ?? null,
            c.rating_before ?? null,
            c.rating_after ?? null,
            c.rating_change ?? null,
            c.performance ?? null,
            now
          );
          recordsProcessed++;
        }

        // 6. Save Topics
        if (profileData.topics) {
          for (const [topic, count] of Object.entries(profileData.topics)) {
            if (count > 0) {
              const topicId = `${userId}_${platform}_${topic}`;
              db.prepare(`
                INSERT INTO platform_topics (id, user_id, platform, topic, problem_count, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, platform, topic) DO UPDATE SET
                  problem_count = CASE
                    WHEN ? THEN platform_topics.problem_count + excluded.problem_count
                    ELSE excluded.problem_count
                  END,
                  updated_at = excluded.updated_at
              `).run(topicId, userId, platform, topic, count, now, isIncremental ? 1 : 0);
              recordsProcessed++;
            }
          }
        }

        // Complete sync log
        db.prepare(`
          UPDATE sync_logs
          SET status = 'success',
              completed_at = ?,
              records_processed = ?
          WHERE id = ?
        `).run(now, recordsProcessed, syncLogId);

        }));
        if (process.env.DATABASE_URL) {
          try { syncLocalReadCache(); } catch { /* non-fatal read cache */ }
        }
        try {
          leaderboardService.recalculateUserScore(userId);
        } catch {
          // Non-fatal: background job will also recalculate
        }
      } catch (dbError) {
        throw dbError;
      }

      return { success: true, data: profileData };
    } catch (err: any) {
      const finishTime = new Date().toISOString();
      const errorMessage = err?.message || 'Unknown sync error';

      // Update log with error
      await withAuthoritativeTransaction(
        { operationType: 'update', entityType: 'sync-log', entityId: syncLogId, payload: { userId, platform, syncLogId, status: 'failed', error: errorMessage }, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE sync_logs SET status = 'failed', error_message = $1, completed_at = $2 WHERE id = $3`, [errorMessage, new Date().toISOString(), syncLogId]);
        },
        () => db.prepare(`
        UPDATE sync_logs
        SET status = 'failed',
            completed_at = ?,
            error_message = ?
        WHERE id = ?
      `).run(finishTime, errorMessage, syncLogId));

      // Update account status to error without deleting or overwriting previous valid statistics
      await withAuthoritativeTransaction(
        { operationType: 'update', entityType: 'platform-sync-state', entityId: `${userId}:${platform}`, payload: { userId, platform, status: 'error', error: errorMessage }, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE platform_accounts SET sync_status = 'error', last_error = $1, updated_at = $2 WHERE user_id = $3 AND platform = $4`, [errorMessage, new Date().toISOString(), userId, platform]);
        },
        () => db.prepare(`
        UPDATE platform_accounts
        SET connection_status = 'error',
            sync_status = 'error',
            last_error = ?,
            updated_at = ?
        WHERE user_id = ? AND platform = ?
      `).run(errorMessage, finishTime, userId, platform));

      return { success: false, error: errorMessage };
    } finally {
      SyncService.activeSyncLocks.delete(lockKey);
    }
  }

  /**
   * Sync all connected platforms for a user sequentially, isolating failures
   */
  async syncAll(userId: string): Promise<Record<PlatformType, { success: boolean; error?: string }>> {
    const accounts = isPostgresEnabled()
      ? (await postgresAdapter.query(
          `SELECT platform FROM platform_accounts
           WHERE user_id = $1 AND verification_status = 'verified' AND platform IN ('leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder')`,
          [userId]
        )).rows as unknown as { platform: PlatformType }[]
      : getDb().prepare(`
          SELECT platform FROM platform_accounts 
          WHERE user_id = ? AND is_verified = 1 AND platform IN ('leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder')
        `).all(userId) as { platform: PlatformType }[];

    const results: Partial<Record<PlatformType, { success: boolean; error?: string }>> = {};

    for (const acc of accounts) {
      results[acc.platform] = await this.syncPlatform(userId, acc.platform);
    }

    return results as Record<PlatformType, { success: boolean; error?: string }>;
  }
}
