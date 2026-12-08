import { D1Database } from '@cloudflare/workers-types';
import { PlatformType, PlatformAccount } from '../types';
import { getCollector } from '../collectors/index';
import { SyncService } from './sync';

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
  constructor(private db: D1Database) {}

  async connectPlatform(userId: string, platform: PlatformType, usernameOrUrl: string) {
    const username = extractUsername(platform, usernameOrUrl);
    if (!username) {
      throw new Error(`Please provide a valid profile link or username for ${platform}`);
    }

    const collector = getCollector(platform);
    
    const isValid = await collector.validateUsername(username);
    if (!isValid) {
      throw new Error(`Could not verify username '${username}' on ${platform}. Please check the profile link or spelling.`);
    }

    const existing = await this.db.prepare(`
      SELECT id, is_verified, username FROM platform_accounts WHERE user_id = ? AND platform = ?
    `).bind(userId, platform).first<{ id: string; is_verified?: number; username?: string }>();

    const isAlreadyVerified = Boolean(
      existing &&
      existing.is_verified === 1 &&
      existing.username?.toLowerCase() === username.toLowerCase()
    );

    if (!isAlreadyVerified) {
      throw new Error(`Profile ownership verification is required for ${platform} profile '@${username}'. Please complete the verification challenge.`);
    }

    let accountId = '';
    const profileUrl = getCanonicalProfileUrl(platform, username);

    if (existing) {
      accountId = existing.id;
      await this.db.prepare(`
        UPDATE platform_accounts 
        SET username = ?, profile_url = ?, connection_status = 'connected', last_error = NULL, updated_at = datetime('now')
        WHERE id = ?
      `).bind(username, profileUrl, accountId).run();
    } else {
      accountId = crypto.randomUUID();
      await this.db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'connected', 1, datetime('now'), datetime('now'), datetime('now'))
      `).bind(accountId, userId, platform, username, profileUrl).run();
    }

    const syncService = new SyncService(this.db);
    await syncService.syncPlatform(userId, platform);

    return { success: true, message: `Connected ${platform} successfully.` };
  }

  async disconnectPlatform(userId: string, platform: PlatformType) {
    const account = await this.db.prepare(`
      SELECT id FROM platform_accounts WHERE user_id = ? AND platform = ?
    `).bind(userId, platform).first<{ id: string }>();

    if (!account) {
      throw new Error('Platform not connected');
    }

    await this.db.batch([
      this.db.prepare(`DELETE FROM stat_snapshots WHERE platform_account_id = ? OR (user_id = ? AND platform = ?)`).bind(account.id, userId, platform),
      this.db.prepare(`DELETE FROM user_problems WHERE user_id = ? AND problem_id IN (SELECT id FROM problems WHERE platform = ?)`).bind(userId, platform),
      this.db.prepare(`DELETE FROM activity_records WHERE user_id = ? AND platform = ?`).bind(userId, platform),
      this.db.prepare(`DELETE FROM contest_results WHERE user_id = ? AND contest_id IN (SELECT id FROM contests WHERE platform = ?)`).bind(userId, platform),
      this.db.prepare(`DELETE FROM platform_topics WHERE user_id = ? AND platform = ?`).bind(userId, platform),
      this.db.prepare(`DELETE FROM sync_logs WHERE user_id = ? AND platform = ?`).bind(userId, platform),
      this.db.prepare(`DELETE FROM verification_challenges WHERE user_id = ? AND platform = ?`).bind(userId, platform),
      this.db.prepare(`DELETE FROM platform_accounts WHERE id = ?`).bind(account.id)
    ]);

    return { success: true, message: `Disconnected ${platform} successfully.` };
  }

  async getPlatformAccountsWithStats(userId: string) {
    const platforms: PlatformType[] = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder'];

    const { results: accounts } = await this.db.prepare(`
      SELECT id, platform, username, profile_url, connection_status, is_verified, verified_at,
             last_synced_at, last_attempted_sync_at, sync_status, last_error,
             highest_rating, current_rank, max_rank, rating_color, contest_count,
             accepted_submissions, data_completeness
      FROM platform_accounts
      WHERE user_id = ?
    `).bind(userId).all<PlatformAccount>();

    const connectedAccounts = accounts.filter(a => a.connection_status === 'connected');
    const snapMap = new Map<string, any>();
    const datesByPlatform = new Map<string, string[]>();

    if (connectedAccounts.length > 0) {
      const [{ results: snaps }, { results: allDates }] = await Promise.all([
        this.db.prepare(`
          SELECT platform_account_id, total_solved, easy_solved, medium_solved, hard_solved,
                 rating, highest_rating, rank, accepted_submissions, contest_count, accuracy,
                 verdict_distribution, language_distribution, current_streak, longest_streak,
                 total_submissions, active_days, recorded_at
          FROM (
            SELECT s.platform_account_id, s.total_solved, s.easy_solved, s.medium_solved, s.hard_solved,
                   s.rating, s.highest_rating, s.rank, s.accepted_submissions, s.contest_count, s.accuracy,
                   s.verdict_distribution, s.language_distribution, s.current_streak, s.longest_streak,
                   s.total_submissions, s.active_days, s.recorded_at,
                   ROW_NUMBER() OVER (PARTITION BY s.platform_account_id ORDER BY s.recorded_at DESC) as rn
            FROM stat_snapshots s
            WHERE s.user_id = ?
          )
          WHERE rn = 1
        `).bind(userId).all<any>(),
        this.db.prepare(`
          SELECT DISTINCT platform, activity_date
          FROM activity_records
          WHERE user_id = ? AND (problems_solved > 0 OR submissions > 0)
          ORDER BY activity_date ASC
        `).bind(userId).all<{ platform: string; activity_date: string }>()
      ]);

      for (const s of snaps) {
        snapMap.set(s.platform_account_id, s);
      }
      for (const d of allDates) {
        if (!datesByPlatform.has(d.platform)) datesByPlatform.set(d.platform, []);
        datesByPlatform.get(d.platform)!.push(d.activity_date);
      }
    }

    const results = [];

    for (const p of platforms) {
      const acc = accounts.find(a => a.platform === p);
      if (acc && acc.connection_status === 'connected') {
        const snap = snapMap.get(acc.id);
        let statsObj: any = snap ? { ...snap } : null;
        if (statsObj) {
          const accDates = datesByPlatform.get(p);
          if (accDates && accDates.length > 0) {
            const streakCalc = calculateStreaksFromDates(accDates);
            statsObj.current_streak = streakCalc.current_streak;
            statsObj.longest_streak = Math.max(streakCalc.longest_streak, statsObj.longest_streak || 0);
          }
        }

        results.push({
          id: acc.id,
          platform: p,
          connected: true,
          username: acc.username,
          profile_url: acc.profile_url || getCanonicalProfileUrl(p, acc.username),
          last_synced_at: acc.last_synced_at,
          last_attempted_sync_at: acc.last_attempted_sync_at || null,
          sync_status: acc.sync_status || 'idle',
          connection_status: acc.connection_status,
          is_verified: Boolean(acc.is_verified === 1),
          verified_at: acc.verified_at || null,
          last_error: acc.last_error || null,
          highest_rating: acc.highest_rating ?? statsObj?.highest_rating ?? null,
          current_rank: acc.current_rank ?? null,
          max_rank: acc.max_rank ?? null,
          rating_color: acc.rating_color ?? null,
          contest_count: acc.contest_count ?? statsObj?.contest_count ?? 0,
          accepted_submissions: acc.accepted_submissions ?? statsObj?.accepted_submissions ?? 0,
          data_completeness: acc.data_completeness ? (() => { try { return JSON.parse(acc.data_completeness); } catch { return null; } })() : null,
          stats: statsObj ? {
            ...statsObj,
            highest_rating: statsObj.highest_rating ?? acc.highest_rating ?? null,
            current_rank: acc.current_rank ?? null,
            max_rank: acc.max_rank ?? null,
            rating_color: acc.rating_color ?? null,
            contest_count: statsObj.contest_count ?? acc.contest_count ?? 0,
            accepted_submissions: statsObj.accepted_submissions ?? acc.accepted_submissions ?? 0
          } : null
        });
      } else {
        results.push({
          platform: p,
          connected: false,
          username: null,
          profile_url: null,
          last_synced_at: null,
          connection_status: 'not_connected',
          is_verified: false,
          verified_at: null,
          stats: null
        });
      }
    }
    
    return results;
  }
}
