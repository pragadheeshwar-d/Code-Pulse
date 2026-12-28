import { getDb } from '../db/database.js';
import { getCollector } from '../collectors/index.js';
import { SyncService } from './sync.service.js';
import { syncJobService } from './syncJob.service.js';
import { PlatformType, PlatformAccount, StatSnapshot } from '../types/index.js';
import crypto from 'crypto';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

export function extractUsername(platform: PlatformType, input: string): string {
  if (!input) return '';
  let val = input.trim();
  if (!val) return '';

  val = val.split('?')[0].split('#')[0].replace(/\/+$/, '');

  if (val.includes('/') || val.includes('.')) {
    if (platform === 'leetcode') {
      const match = val.match(/leetcode\.(?:com|cn)\/(?:u\/)?([^/]+)/i);
      if (match && match[1]) return match[1].trim();
    } else if (platform === 'codechef') {
      const match = val.match(/codechef\.com\/users\/([^/]+)/i);
      if (match && match[1]) return match[1].trim();
    } else if (platform === 'codeforces') {
      const match = val.match(/codeforces\.com\/profile\/([^/]+)/i);
      if (match && match[1]) return match[1].trim();
    } else if (platform === 'geeksforgeeks') {
      const match = val.match(/geeksforgeeks\.org\/(?:profile|user)\/([^/]+)/i);
      if (match && match[1]) return match[1].trim();
    } else if (platform === 'atcoder') {
      const match = val.match(/atcoder\.jp\/users\/([^/]+)/i);
      if (match && match[1]) return match[1].trim();
    }

    const segments = val.split('/').filter(Boolean);
    if (segments.length > 0) {
      const last = segments[segments.length - 1].trim();
      const reserved = ['u', 'profile', 'users', 'user', 'practice', 'leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder', 'www'];
      if (last && !reserved.includes(last.toLowerCase())) {
        return last;
      }
    }
  }

  return val.replace(/^@+/, '').trim();
}

export function getCanonicalProfileUrl(platform: PlatformType, username: string): string {
  const handle = username.trim().replace(/^@+/, '');
  switch (platform) {
    case 'leetcode':
      return `https://leetcode.com/u/${handle}/`;
    case 'codeforces':
      return `https://codeforces.com/profile/${handle}`;
    case 'codechef':
      return `https://www.codechef.com/users/${handle}`;
    case 'geeksforgeeks':
      return `https://www.geeksforgeeks.org/profile/${handle}`;
    case 'atcoder':
      return `https://atcoder.jp/users/${handle}`;
    case 'github':
      return `https://github.com/${handle}`;
    default:
      return `https://${platform}.com/${handle}`;
  }
}

export function calculateStreaksFromDates(sortedDateStrings: string[]): { current_streak: number; longest_streak: number } {
  if (!sortedDateStrings || sortedDateStrings.length === 0) return { current_streak: 0, longest_streak: 0 };
  
  const sorted = Array.from(new Set(sortedDateStrings)).sort();
  let longest = 0;
  let tempStreak = 0;
  let prevDate: Date | null = null;

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const yesterdayStr = new Date(now.getTime() - 86400000).toISOString().split('T')[0];

  for (const dateStr of sorted) {
    const curDate = new Date(dateStr + 'T00:00:00Z');
    if (prevDate) {
      const diffDays = Math.round((curDate.getTime() - prevDate.getTime()) / 86400000);
      if (diffDays === 1) {
        tempStreak++;
      } else if (diffDays > 1) {
        tempStreak = 1;
      }
    } else {
      tempStreak = 1;
    }
    if (tempStreak > longest) longest = tempStreak;
    prevDate = curDate;
  }

  const lastDate = sorted[sorted.length - 1];
  let current = 0;
  if (lastDate === todayStr || lastDate === yesterdayStr) {
    current = tempStreak;
  }

  return { current_streak: current, longest_streak: longest };
}

export class PlatformService {
  private syncService = new SyncService();

  async connectPlatform(userId: string, platform: PlatformType, usernameOrUrl: string): Promise<{ account: PlatformAccount; syncResult: any }> {
    const trimmedUsername = extractUsername(platform, usernameOrUrl);
    if (!trimmedUsername) {
      throw new Error(`Please provide a valid profile link or username for ${platform}`);
    }

    const collector = getCollector(platform);
    const isValid = await collector.validateUsername(trimmedUsername);
    if (!isValid) {
      throw new Error(`Could not verify username '${trimmedUsername}' on ${platform}. Please check the profile link or spelling.`);
    }

    const db = isPostgresEnabled() ? (null as any) : getDb();
    const now = new Date().toISOString();
    const existing = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT * FROM platform_accounts WHERE user_id = $1 AND platform = $2',
          [userId, platform]
        )).rows[0] as unknown as PlatformAccount | undefined
      : db.prepare(`
          SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?
        `).get(userId, platform) as PlatformAccount | undefined;

    // Security Rule: Require ownership verification before linking or modifying external accounts
    const isAlreadyVerified = Boolean(
      existing &&
      existing.is_verified === 1 &&
      existing.username.toLowerCase() === trimmedUsername.toLowerCase()
    );

    if (!isAlreadyVerified) {
      throw new Error(`Profile ownership verification is required for ${platform} profile '@${trimmedUsername}'. Please complete the verification challenge.`);
    }

    let accountId: string;
    const profileUrl = getCanonicalProfileUrl(platform, trimmedUsername);

    if (existing) {
      accountId = existing.id;
      await withAuthoritativeTransaction(
        { operationType: 'update', entityType: 'platform_account', entityId: accountId, payload: { userId, platform, username: trimmedUsername, connected: true }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `UPDATE platform_accounts SET username = $1, connected = 1, last_error = NULL, updated_at = $2 WHERE id = $3`,
            [trimmedUsername, now, accountId]
          );
        },
        () => db.prepare(`
          UPDATE platform_accounts
          SET username = ?,
              profile_url = ?,
              connection_status = 'connected',
              last_error = NULL,
              updated_at = ?
          WHERE id = ?
        `).run(trimmedUsername, profileUrl, now, accountId)
      );
    } else {
      accountId = crypto.randomUUID();
      await withAuthoritativeTransaction(
        { operationType: 'insert', entityType: 'platform_account', entityId: accountId, payload: { userId, platform, username: trimmedUsername, connected: true }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `INSERT INTO platform_accounts (id, user_id, platform, username, connected, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 1, $5, $6)`,
            [accountId, userId, platform, trimmedUsername, now, now]
          );
        },
        () => db.prepare(`
          INSERT INTO platform_accounts (
            id, user_id, platform, username, profile_url, connection_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'connected', ?, ?)
        `).run(accountId, userId, platform, trimmedUsername, profileUrl, now, now)
      );
    }

    // Trigger bounded initial sync via shared queue (does not bypass unlink/relink controls)
    let syncResult: any = null;
    try {
      syncResult = await syncJobService.enqueueSyncJob(userId, {
        requestType: 'initial',
        platform
      });
    } catch (syncErr: any) {
      syncResult = { skipped: true, reason: syncErr?.code || syncErr?.message || 'INITIAL_SYNC_NOT_ELIGIBLE' };
    }

    const account = isPostgresEnabled()
      ? (await postgresAdapter.query(`SELECT * FROM platform_accounts WHERE id = $1`, [accountId])).rows[0] as unknown as PlatformAccount
      : db.prepare(`SELECT * FROM platform_accounts WHERE id = ?`).get(accountId) as unknown as PlatformAccount;
    return { account, syncResult };
  }

  /**
   * Option B (Link First, Verify Later):
   * Links an external platform handle immediately with is_verified = 0 for personal dashboard preview,
   * and fetches personal stats once. Excluded from leaderboards, public profiles, and evaluations until verified.
   */
  async linkUnverifiedPlatform(userId: string, platform: PlatformType, username: string) {
    const trimmedUsername = extractUsername(platform, username);
    if (!trimmedUsername) {
      throw new Error('Valid username or profile link is required');
    }

    const db = isPostgresEnabled() ? (null as any) : getDb();
    const now = new Date().toISOString();
    const profileUrl = getCanonicalProfileUrl(platform, trimmedUsername);
    const existing = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT * FROM platform_accounts WHERE user_id = $1 AND platform = $2',
          [userId, platform]
        )).rows[0] as unknown as PlatformAccount | undefined
      : db.prepare(`SELECT * FROM platform_accounts WHERE user_id = ? AND platform = ?`).get(userId, platform) as PlatformAccount | undefined;

    const keepVerified = Boolean(
      existing &&
      existing.is_verified === 1 &&
      existing.username.toLowerCase() === trimmedUsername.toLowerCase()
    );

    let accountId: string;
    if (existing) {
      accountId = existing.id;
      await withAuthoritativeTransaction(
        { operationType: 'update', entityType: 'platform_account', entityId: accountId, payload: { userId, platform, username: trimmedUsername, connected: true, is_verified: keepVerified ? 1 : 0 }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `UPDATE platform_accounts
             SET username = $1, profile_url = $2, connection_status = 'connected', connected = 1,
                 is_verified = $3, verified_at = CASE WHEN $3 = 1 THEN verified_at ELSE NULL END,
                 last_error = NULL, updated_at = $4
             WHERE id = $5`,
            [trimmedUsername, profileUrl, keepVerified ? 1 : 0, now, accountId]
          );
        },
        () => db.prepare(`
          UPDATE platform_accounts
          SET username = ?, profile_url = ?, connection_status = 'connected',
              is_verified = ?, verified_at = CASE WHEN ? = 1 THEN verified_at ELSE NULL END,
              last_error = NULL, updated_at = ?
          WHERE id = ?
        `).run(trimmedUsername, profileUrl, keepVerified ? 1 : 0, keepVerified ? 1 : 0, now, accountId)
      );
    } else {
      accountId = crypto.randomUUID();
      await withAuthoritativeTransaction(
        { operationType: 'insert', entityType: 'platform_account', entityId: accountId, payload: { userId, platform, username: trimmedUsername, connected: true, is_verified: 0 }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, connected, is_verified, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, 'connected', 1, 0, $6, $7)`,
            [accountId, userId, platform, trimmedUsername, profileUrl, now, now]
          );
        },
        () => db.prepare(`
          INSERT INTO platform_accounts (
            id, user_id, platform, username, profile_url, connection_status, is_verified, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'connected', 0, ?, ?)
        `).run(accountId, userId, platform, trimmedUsername, profileUrl, now, now)
      );
    }

    let syncResult: any = null;
    try {
      const syncService = new SyncService();
      syncResult = await syncService.syncPlatform(userId, platform, { allowUnverified: true });
    } catch (syncErr: any) {
      syncResult = { success: false, error: syncErr?.message || 'Initial stats fetch failed' };
    }

    const account = isPostgresEnabled()
      ? (await postgresAdapter.query(`SELECT * FROM platform_accounts WHERE id = $1`, [accountId])).rows[0] as unknown as PlatformAccount
      : db.prepare(`SELECT * FROM platform_accounts WHERE id = ?`).get(accountId) as unknown as PlatformAccount;
    return { account, syncResult };
  }

  async disconnectPlatform(userId: string, platform: PlatformType): Promise<boolean> {
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const account = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT id FROM platform_accounts WHERE user_id = $1 AND platform = $2',
          [userId, platform]
        )).rows[0] as { id: string } | undefined
      : db.prepare(`
          SELECT id FROM platform_accounts WHERE user_id = ? AND platform = ?
        `).get(userId, platform) as { id: string } | undefined;

    if (!account) {
      const result = await withAuthoritativeTransaction(
        { operationType: 'delete', entityType: 'verification-challenge', entityId: `${userId}:${platform}`, payload: { userId, platform }, schemaVersion: 1 },
        async (_client) => ({ changes: 0 }),
        () => db.prepare(`DELETE FROM verification_challenges WHERE user_id = ? AND platform = ?`).run(userId, platform)
      );
      return Number((result as any).changes ?? 0) > 0;
    }

    await withAuthoritativeTransaction(
      { operationType: 'delete', entityType: 'platform-account-and-data', entityId: account.id, payload: { userId, platform }, schemaVersion: 1 },
      async (client) => {
        await client.query(`DELETE FROM stat_snapshots WHERE user_id = $1 AND platform = $2`, [userId, platform]);
        await client.query(`DELETE FROM sync_logs WHERE user_id = $1 AND platform = $2`, [userId, platform]);
        await client.query(`DELETE FROM platform_accounts WHERE id = $1`, [account.id]);
      },
      () => {
        db.prepare(`DELETE FROM verification_challenges WHERE user_id = ? AND platform = ?`).run(userId, platform);
        db.prepare(`DELETE FROM contest_results WHERE user_id = ? AND contest_id IN (SELECT id FROM contests WHERE platform = ?)`).run(userId, platform);
        db.prepare(`DELETE FROM activity_records WHERE user_id = ? AND platform = ?`).run(userId, platform);
        db.prepare(`DELETE FROM user_problems WHERE user_id = ? AND problem_id IN (SELECT id FROM problems WHERE platform = ?)`).run(userId, platform);
        db.prepare(`DELETE FROM stat_snapshots WHERE user_id = ? AND platform = ?`).run(userId, platform);
        db.prepare(`DELETE FROM sync_logs WHERE user_id = ? AND platform = ?`).run(userId, platform);
        db.prepare(`DELETE FROM platform_accounts WHERE id = ?`).run(account.id);
      }
    );
    return true;
  }

  async getPlatformAccountsWithStats(userId: string) {
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const platforms: PlatformType[] = ['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder'];

    const accounts = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT * FROM platform_accounts WHERE user_id = $1',
          [userId]
        )).rows as unknown as PlatformAccount[]
      : db.prepare(`
          SELECT * FROM platform_accounts WHERE user_id = ?
        `).all(userId) as unknown as PlatformAccount[];

    const accountMap = new Map<PlatformType, PlatformAccount>();
    for (const acc of accounts) {
      accountMap.set(acc.platform, acc);
    }

    return Promise.all(platforms.map(async (platform) => {
      const acc = accountMap.get(platform);
      if (!acc) {
        return {
          platform,
          connected: false,
          is_verified: false,
          verified_at: null,
          username: null,
          profile_url: null,
          last_synced_at: null,
          connection_status: 'not_connected',
          stats: null
        };
      }

      // Get latest snapshot for this account
      const latestSnapshot = isPostgresEnabled()
        ? (await postgresAdapter.query(
            `SELECT * FROM stat_snapshots
             WHERE platform_account_id = $1
             ORDER BY recorded_at DESC
             LIMIT 1`,
            [acc.id]
          )).rows[0] as unknown as StatSnapshot | undefined
        : db.prepare(`
            SELECT * FROM stat_snapshots
            WHERE platform_account_id = ?
            ORDER BY recorded_at DESC
            LIMIT 1
          `).get(acc.id) as StatSnapshot | undefined;

      let currentStreak = latestSnapshot?.current_streak || 0;
      let longestStreak = latestSnapshot?.longest_streak || 0;

      const accDates = isPostgresEnabled()
        ? (await postgresAdapter.query(
            `SELECT DISTINCT activity_date FROM activity_records
             WHERE user_id = $1 AND platform = $2 AND (problems_solved > 0 OR submissions > 0)
             ORDER BY activity_date ASC`,
            [userId, platform]
          )).rows as unknown as { activity_date: string }[]
        : db.prepare(`
            SELECT DISTINCT activity_date FROM activity_records
            WHERE user_id = ? AND platform = ? AND (problems_solved > 0 OR submissions > 0)
            ORDER BY activity_date ASC
          `).all(userId, platform) as { activity_date: string }[];

      if (accDates && accDates.length > 0) {
        const streakCalc = calculateStreaksFromDates(accDates.map(d => d.activity_date));
        currentStreak = streakCalc.current_streak;
        longestStreak = Math.max(streakCalc.longest_streak, longestStreak);
      }

      return {
        id: acc.id,
        platform,
        connected: acc.connection_status === 'connected',
        is_verified: Boolean(acc.is_verified === 1),
        verified_at: acc.verified_at || null,
        username: acc.username,
        profile_url: acc.profile_url,
        last_synced_at: acc.last_synced_at,
        last_attempted_sync_at: acc.last_attempted_sync_at || null,
        sync_status: acc.sync_status || 'idle',
        connection_status: acc.connection_status,
        last_error: acc.last_error,
        highest_rating: acc.highest_rating ?? latestSnapshot?.highest_rating ?? null,
        current_rank: acc.current_rank ?? null,
        max_rank: acc.max_rank ?? null,
        rating_color: acc.rating_color ?? null,
        contest_count: acc.contest_count ?? latestSnapshot?.contest_count ?? 0,
        accepted_submissions: acc.accepted_submissions ?? latestSnapshot?.accepted_submissions ?? 0,
        data_completeness: acc.data_completeness ? (() => { try { return JSON.parse(acc.data_completeness); } catch { return null; } })() : null,
        stats: latestSnapshot ? {
          total_solved: latestSnapshot.total_solved,
          easy_solved: latestSnapshot.easy_solved,
          medium_solved: latestSnapshot.medium_solved,
          hard_solved: latestSnapshot.hard_solved,
          rating: latestSnapshot.rating,
          highest_rating: latestSnapshot.highest_rating ?? acc.highest_rating ?? null,
          rank: latestSnapshot.rank,
          current_rank: acc.current_rank ?? null,
          max_rank: acc.max_rank ?? null,
          rating_color: acc.rating_color ?? null,
          contest_count: latestSnapshot.contest_count ?? acc.contest_count ?? 0,
          accepted_submissions: latestSnapshot.accepted_submissions ?? acc.accepted_submissions ?? 0,
          accuracy: latestSnapshot.accuracy ?? null,
          current_streak: currentStreak,
          longest_streak: longestStreak,
          total_submissions: latestSnapshot.total_submissions,
          active_days: latestSnapshot.active_days,
          recorded_at: latestSnapshot.recorded_at
        } : null
      };
    }));
  }
}
