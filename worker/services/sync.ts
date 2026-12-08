import { D1Database } from '@cloudflare/workers-types';
import { PlatformType } from '../types';
import { getCollector } from '../collectors/index';

export class SyncService {
  constructor(private db: D1Database) {}

  async syncPlatform(userId: string, platform: PlatformType) {
    const existingLock = await this.db.prepare(`
      SELECT id FROM sync_logs 
      WHERE user_id = ? AND platform = ? AND status = 'in_progress' AND started_at > datetime('now', '-5 minutes')
    `).bind(userId, platform).first<{ id: string }>();

    if (existingLock) {
      return { success: false, error: 'Sync already in progress' };
    }

    const logId = crypto.randomUUID();
    await this.db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, started_at)
      VALUES (?, ?, ?, 'in_progress', datetime('now'))
    `).bind(logId, userId, platform).run();

    try {
      const account = await this.db.prepare(`
        SELECT id, username, is_verified, sync_cursor, highest_rating, contest_count, accepted_submissions
        FROM platform_accounts WHERE user_id = ? AND platform = ? AND connection_status IN ('connected', 'error')
      `).bind(userId, platform).first<{
        id: string;
        username: string;
        is_verified?: number;
        sync_cursor?: string | null;
        highest_rating?: number | null;
        contest_count?: number;
        accepted_submissions?: number;
      }>();

      if (!account) {
        throw new Error(`Account not found or not connected for ${platform}`);
      }

      if (account.is_verified !== 1) {
        throw new Error(`Platform profile for ${platform} is not verified. Complete ownership verification before synchronizing.`);
      }

      await this.db.prepare(`
        UPDATE platform_accounts SET last_attempted_sync_at = datetime('now'), sync_status = 'syncing' WHERE id = ?
      `).bind(account.id).run();

      const prevSnapshot = await this.db.prepare(`
        SELECT total_solved, easy_solved, medium_solved, hard_solved, rating, highest_rating,
               accuracy, longest_streak, total_submissions, active_days, accepted_submissions
        FROM stat_snapshots WHERE platform_account_id = ? ORDER BY recorded_at DESC LIMIT 1
      `).bind(account.id).first<any>();

      const collector = getCollector(platform);
      const isIncremental = Boolean(account.sync_cursor);
      const data = await collector.fetchProfile(account.username, {
        syncCursor: account.sync_cursor || null
      });

      const MAX_BATCH_SIZE = 50;
      const existingProblemExtIds = new Set<string>();
      if (isIncremental && data.recent_problems.length > 0) {
        const extIds = Array.from(new Set(data.recent_problems.map(p => p.external_id).filter(Boolean)));
        for (let i = 0; i < extIds.length; i += 60) {
          const chunk = extIds.slice(i, i + 60);
          const placeholders = chunk.map(() => '?').join(', ');
          const { results: existingRows } = await this.db.prepare(`
            SELECT p.external_problem_id
            FROM user_problems up
            JOIN problems p ON p.id = up.problem_id
            WHERE up.user_id = ? AND p.platform = ? AND p.external_problem_id IN (${placeholders})
          `).bind(userId, platform, ...chunk).all<{ external_problem_id: string }>();
          for (const r of existingRows) {
            existingProblemExtIds.add(r.external_problem_id);
          }
        }
      }

      const problemStmts = [];
      for (const p of data.recent_problems) {
        if (isIncremental && existingProblemExtIds.has(p.external_id)) {
          continue;
        }
        const problemId = `${platform}_${p.external_id}`;
        problemStmts.push(this.db.prepare(`
          INSERT INTO problems (id, platform, external_problem_id, title, slug, url, difficulty, topic, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT (platform, external_problem_id) DO UPDATE SET
            title = excluded.title,
            slug = excluded.slug,
            url = excluded.url,
            difficulty = excluded.difficulty,
            topic = COALESCE(excluded.topic, problems.topic)
        `).bind(
          problemId, platform, p.external_id, p.title, p.slug || null, p.url || null, p.difficulty, p.topic || null
        ));

        const userProblemId = `${userId}_${problemId}`;
        problemStmts.push(this.db.prepare(`
          INSERT INTO user_problems (id, user_id, problem_id, solved_at, first_seen_at)
          VALUES (?, ?, ?, ?, datetime('now'))
          ON CONFLICT (user_id, problem_id) DO NOTHING
        `).bind(
          userProblemId, userId, problemId, p.solved_at
        ));
      }

      for (let i = 0; i < problemStmts.length; i += MAX_BATCH_SIZE) {
        await this.db.batch(problemStmts.slice(i, i + MAX_BATCH_SIZE));
      }

      let effectiveTotalSolved = data.total_solved;
      let effectiveEasy = data.easy_solved;
      let effectiveMedium = data.medium_solved;
      let effectiveHard = data.hard_solved;
      let effectiveTotalSubmissions = data.total_submissions;
      let effectiveAcceptedSubmissions = data.accepted_submissions ?? 0;

      if (isIncremental && prevSnapshot) {
        const dbCountRow = await this.db.prepare(`
          SELECT COUNT(*) as cnt FROM user_problems up
          JOIN problems p ON p.id = up.problem_id
          WHERE up.user_id = ? AND p.platform = ?
        `).bind(userId, platform).first<{ cnt: number }>();

        effectiveTotalSolved = Math.max(data.total_solved, dbCountRow?.cnt || 0, prevSnapshot.total_solved || 0);
        effectiveEasy = (prevSnapshot.easy_solved || 0) + data.easy_solved;
        effectiveMedium = (prevSnapshot.medium_solved || 0) + data.medium_solved;
        effectiveHard = (prevSnapshot.hard_solved || 0) + data.hard_solved;
        effectiveTotalSubmissions = (prevSnapshot.total_submissions || 0) + data.total_submissions;
        effectiveAcceptedSubmissions = (prevSnapshot.accepted_submissions || 0) + (data.accepted_submissions || 0);
      }

      const effectiveAccuracy = effectiveTotalSubmissions > 0
        ? Math.round((effectiveAcceptedSubmissions / effectiveTotalSubmissions) * 1000) / 10
        : (data.accuracy ?? prevSnapshot?.accuracy ?? null);

      const effectiveRating = data.rating ?? prevSnapshot?.rating ?? null;
      const effectiveHighestRating = data.highest_rating ?? account.highest_rating ?? prevSnapshot?.highest_rating ?? null;
      const effectiveContestCount = Math.max(data.contest_count ?? data.contests.length, account.contest_count ?? 0);

      const snapshotId = crypto.randomUUID();
      await this.db.prepare(`
        INSERT INTO stat_snapshots (
          id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, 
          rating, highest_rating, rank, accepted_submissions, contest_count, accuracy,
          verdict_distribution, language_distribution,
          current_streak, longest_streak, total_submissions, active_days, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        snapshotId, account.id, userId, platform,
        effectiveTotalSolved, effectiveEasy, effectiveMedium, effectiveHard,
        effectiveRating, effectiveHighestRating, data.rank,
        effectiveAcceptedSubmissions, effectiveContestCount, effectiveAccuracy,
        data.verdict_distribution ? JSON.stringify(data.verdict_distribution) : null,
        data.language_distribution ? JSON.stringify(data.language_distribution) : null,
        data.current_streak,
        Math.max(data.longest_streak, prevSnapshot?.longest_streak || 0),
        effectiveTotalSubmissions,
        Math.max(data.active_days, prevSnapshot?.active_days || 0)
      ).run();

      const activityStmts = [];
      for (const a of data.activities) {
        const actId = `${userId}_${platform}_${a.activity_date}`;
        activityStmts.push(this.db.prepare(`
          INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved, submissions, rating_change)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (user_id, platform, activity_date) DO UPDATE SET
            problems_solved = MAX(activity_records.problems_solved, excluded.problems_solved),
            submissions = MAX(activity_records.submissions, excluded.submissions),
            rating_change = COALESCE(excluded.rating_change, activity_records.rating_change)
        `).bind(
          actId, userId, platform, a.activity_date, a.problems_solved, a.submissions, a.rating_change || null
        ));
      }
      for (let i = 0; i < activityStmts.length; i += MAX_BATCH_SIZE) {
        await this.db.batch(activityStmts.slice(i, i + MAX_BATCH_SIZE));
      }

      const contestStmts = [];
      for (const c of data.contests) {
        const contestId = `${platform}_${c.external_contest_id}`;
        contestStmts.push(this.db.prepare(`
          INSERT INTO contests (id, platform, external_contest_id, name, contest_date, url)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (platform, external_contest_id) DO UPDATE SET
            name = excluded.name,
            contest_date = excluded.contest_date,
            url = excluded.url
        `).bind(
          contestId, platform, c.external_contest_id, c.name, c.contest_date, c.url || null
        ));

        const contestResultId = `${userId}_${contestId}`;
        contestStmts.push(this.db.prepare(`
          INSERT INTO contest_results (id, user_id, contest_id, rank, problems_solved, rating_before, rating_after, rating_change, performance, recorded_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT (user_id, contest_id) DO UPDATE SET
            rank = excluded.rank,
            problems_solved = excluded.problems_solved,
            rating_before = excluded.rating_before,
            rating_after = excluded.rating_after,
            rating_change = excluded.rating_change,
            performance = COALESCE(excluded.performance, contest_results.performance)
        `).bind(
          contestResultId, userId, contestId,
          c.rank ?? null, c.problems_solved ?? null, c.rating_before ?? null,
          c.rating_after ?? null, c.rating_change ?? null, c.performance ?? null
        ));
      }
      for (let i = 0; i < contestStmts.length; i += MAX_BATCH_SIZE) {
        await this.db.batch(contestStmts.slice(i, i + MAX_BATCH_SIZE));
      }

      if (data.topics) {
        const topicStmts = [];
        for (const [topic, count] of Object.entries(data.topics)) {
          if (count > 0) {
            const topicId = `${userId}_${platform}_${topic}`;
            topicStmts.push(this.db.prepare(`
              INSERT INTO platform_topics (id, user_id, platform, topic, problem_count, updated_at)
              VALUES (?, ?, ?, ?, ?, datetime('now'))
              ON CONFLICT (user_id, platform, topic) DO UPDATE SET
                problem_count = CASE
                  WHEN ? THEN platform_topics.problem_count + excluded.problem_count
                  ELSE excluded.problem_count
                END,
                updated_at = datetime('now')
            `).bind(topicId, userId, platform, topic, count, isIncremental ? 1 : 0));
          }
        }
        for (let i = 0; i < topicStmts.length; i += MAX_BATCH_SIZE) {
          await this.db.batch(topicStmts.slice(i, i + MAX_BATCH_SIZE));
        }
      }

      await this.db.prepare(`
        UPDATE platform_accounts
        SET connection_status = 'connected',
            last_synced_at = datetime('now'),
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
            updated_at = datetime('now')
        WHERE id = ?
      `).bind(
        effectiveHighestRating,
        data.current_rank ?? null,
        data.max_rank ?? null,
        data.rating_color ?? null,
        effectiveContestCount,
        effectiveAcceptedSubmissions,
        data.sync_cursor ?? null,
        data.data_completeness ? JSON.stringify(data.data_completeness) : null,
        account.id
      ).run();

      await this.db.prepare(`
        UPDATE sync_logs SET status = 'completed', completed_at = datetime('now') WHERE id = ?
      `).bind(logId).run();

      return { success: true };

    } catch (error: any) {
      await this.db.prepare(`
        UPDATE sync_logs SET status = 'failed', error_message = ?, completed_at = datetime('now') WHERE id = ?
      `).bind(error.message, logId).run();

      await this.db.prepare(`
        UPDATE platform_accounts
        SET connection_status = 'error', sync_status = 'error', last_error = ?, updated_at = datetime('now')
        WHERE user_id = ? AND platform = ?
      `).bind(error.message, userId, platform).run();

      return { success: false, error: error.message };
    }
  }

  async syncAll(userId: string) {
    const { results: accounts } = await this.db.prepare(`
      SELECT platform FROM platform_accounts WHERE user_id = ? AND connection_status IN ('connected', 'error') AND is_verified = 1
    `).bind(userId).all<{ platform: PlatformType }>();

    const results = [];
    for (const acc of accounts) {
      try {
        const res = await this.syncPlatform(userId, acc.platform);
        results.push({ platform: acc.platform, ...res });
      } catch (err: any) {
        results.push({ platform: acc.platform, success: false, error: err.message || 'Sync failed' });
      }
    }

    return results;
  }
}
