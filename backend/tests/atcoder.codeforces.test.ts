import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { AtCoderCollector, getAtCoderRatingColor, clearAtCoderModelsCache } from '../src/collectors/atcoder.collector.js';
import { CodeforcesCollector } from '../src/collectors/codeforces.collector.js';
import { AtCoderVerificationAdapter } from '../src/verification/adapters/atcoder.adapter.js';
import { VerificationService } from '../src/verification/verification.service.js';
import { SyncService } from '../src/services/sync.service.js';
import { PlatformService, extractUsername, getCanonicalProfileUrl } from '../src/services/platform.service.js';
import { AnalyticsService, classifyAtCoderProblemIndex } from '../src/services/analytics.service.js';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import crypto from 'crypto';

const originalFetch = globalThis.fetch;

function mockResponse(body: any, status = 200, headers: Record<string, string> = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': typeof body === 'string' ? 'text/html' : 'application/json', ...headers }
  });
}

describe('AtCoder & Codeforces Integration Suite', () => {
  beforeEach(() => {
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
    clearAtCoderModelsCache();
    const db = getDb();
    try {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('DELETE FROM platform_accounts;');
      db.exec('DELETE FROM verification_challenges;');
      db.exec('DELETE FROM stat_snapshots;');
      db.exec('DELETE FROM user_problems;');
      db.exec('DELETE FROM activity_records;');
      db.exec('DELETE FROM contest_results;');
      db.exec('DELETE FROM sync_logs;');
      db.exec('DELETE FROM users WHERE id != "user_default";');
      db.exec('PRAGMA foreign_keys = ON;');
    } catch {}
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  afterAll(() => {
    closeDb();
  });

  describe('1. AtCoder Collector & Rating Tier Logic', () => {
    it('maps AtCoder rating colors accurately across all tiers', () => {
      expect(getAtCoderRatingColor(null)).toBe('Unrated');
      expect(getAtCoderRatingColor(350)).toBe('Gray');
      expect(getAtCoderRatingColor(799)).toBe('Brown');
      expect(getAtCoderRatingColor(1000)).toBe('Green');
      expect(getAtCoderRatingColor(1400)).toBe('Cyan');
      expect(getAtCoderRatingColor(1800)).toBe('Blue');
      expect(getAtCoderRatingColor(2200)).toBe('Yellow');
      expect(getAtCoderRatingColor(2600)).toBe('Orange');
      expect(getAtCoderRatingColor(3200)).toBe('Red');
    });

    it('validates valid and invalid AtCoder usernames', async () => {
      const collector = new AtCoderCollector();
      expect(await collector.validateUsername('bad handle!')).toBe(false);

      globalThis.fetch = vi.fn(async (url: any) => {
        if (String(url).includes('/users/tourist')) {
          return mockResponse([{ IsRated: true, NewRating: 3800 }]);
        }
        return mockResponse('Not Found', 404);
      }) as any;

      expect(await collector.validateUsername('tourist')).toBe(true);
      expect(await collector.validateUsername('nonexistent_xyz')).toBe(false);
    });

    it('falls back to Kenkoooo ac_rank when atcoder.jp returns 403', async () => {
      const collector = new AtCoderCollector();
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp')) return mockResponse('Forbidden', 403);
        if (u.includes('kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user=Pragadheeshwar')) {
          return mockResponse({ count: 75, rank: 82980 });
        }
        return mockResponse({ error: 'not found' }, 404);
      }) as any;

      expect(await collector.validateUsername('Pragadheeshwar')).toBe(true);
      expect(await collector.validateUsername('nonexistent_xyz')).toBe(false);
    });

    it('fetches AtCoder profile, deduplicates accepted problems, and maps contest performance', async () => {
      const collector = new AtCoderCollector();

      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/users/chokudai/history/json')) {
          return mockResponse([
            {
              IsRated: true,
              Place: 10,
              OldRating: 2500,
              NewRating: 2610,
              Performance: 2950,
              ContestScreenName: 'abc300.contest.atcoder.jp',
              ContestNameEn: 'AtCoder Beginner Contest 300',
              EndTime: '2026-01-10T12:00:00+09:00'
            },
            {
              IsRated: true,
              Place: 25,
              OldRating: 2610,
              NewRating: 2580,
              Performance: 2400,
              ContestScreenName: 'arc160.contest.atcoder.jp',
              ContestNameEn: 'AtCoder Regular Contest 160',
              EndTime: '2026-01-20T12:00:00+09:00'
            }
          ]);
        }
        if (u.includes('/ac_rank')) {
          return mockResponse({ count: 2, rank: 500 });
        }
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 1, epoch_second: 1700000000, problem_id: 'abc300_a', contest_id: 'abc300', user_id: 'chokudai', language: 'C++ 20', point: 100, length: 200, result: 'AC' },
            { id: 2, epoch_second: 1700000100, problem_id: 'abc300_a', contest_id: 'abc300', user_id: 'chokudai', language: 'C++ 20', point: 100, length: 210, result: 'AC' }, // duplicate AC
            { id: 3, epoch_second: 1700000200, problem_id: 'abc300_b', contest_id: 'abc300', user_id: 'chokudai', language: 'Python', point: 0, length: 150, result: 'WA' },
            { id: 4, epoch_second: 1700000300, problem_id: 'abc300_b', contest_id: 'abc300', user_id: 'chokudai', language: 'Python', point: 200, length: 180, result: 'AC' }
          ]);
        }
        if (u.includes('problem-models.json')) {
          return mockResponse({
            abc300_a: { difficulty: 120 },
            abc300_b: { difficulty: 950 }
          });
        }
        return mockResponse({}, 404);
      }) as any;

      const data = await collector.fetchProfile('chokudai');
      expect(data.platform).toBe('atcoder');
      expect(data.rating).toBe(2580);
      expect(data.highest_rating).toBe(2610);
      expect(data.rating_color).toBe('Orange');
      expect(data.total_solved).toBe(2); // abc300_a + abc300_b (deduplicated)
      expect(data.accepted_submissions).toBe(3); // 3 AC submissions
      expect(data.total_submissions).toBe(4);
      expect(data.accuracy).toBe(75);
      expect(data.easy_solved).toBe(1);
      expect(data.medium_solved).toBe(1);
      expect(data.contest_count).toBe(2);
      expect(data.contests[0].performance).toBe(2950);
      expect(data.verdict_distribution).toEqual({ AC: 3, WA: 1 });
      expect(data.data_completeness?.submissions_complete).toBe(true);
    });

    it('handles empty submission history and unrated AtCoder user gracefully', async () => {
      const collector = new AtCoderCollector();
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) return mockResponse({ count: 0, rank: 0 });
        if (u.includes('/user/submissions')) return mockResponse([]);
        return mockResponse({}, 404);
      }) as any;

      const data = await collector.fetchProfile('new_atcoder_user');
      expect(data.rating).toBeNull();
      expect(data.highest_rating).toBeNull();
      expect(data.rating_color).toBe('Unrated');
      expect(data.total_solved).toBe(0);
      expect(data.total_submissions).toBe(0);
      expect(data.accuracy).toBeNull();
      expect(data.contests).toHaveLength(0);
    });

    it('handles rate limits (429) with retry and marks partial completeness on failure', async () => {
      const collector = new AtCoderCollector();
      let rankCalls = 0;
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) {
          rankCalls++;
          if (rankCalls === 1) return mockResponse('Rate limited', 429, { 'Retry-After': '0' });
          return mockResponse({ count: 5, rank: 100 });
        }
        if (u.includes('/user/submissions')) {
          return mockResponse('Service Unavailable', 503);
        }
        return mockResponse({}, 404);
      }) as any;

      const data = await collector.fetchProfile('retry_user');
      expect(rankCalls).toBe(2);
      expect(data.total_solved).toBe(5);
      expect(data.data_completeness?.submissions_complete).toBe(false);
    });
  });

  describe('2. Codeforces Collector & Incremental Sync', () => {
    it('fetches Codeforces user info, contests, and deduplicates contestId-index problems', async () => {
      const collector = new CodeforcesCollector();

      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('user.info')) {
          return mockResponse({
            status: 'OK',
            result: [{
              handle: 'tourist',
              rating: 3800,
              maxRating: 3979,
              rank: 'legendary grandmaster',
              maxRank: 'legendary grandmaster',
              registrationTimeSeconds: 1264870000,
              lastOnlineTimeSeconds: 1700000000
            }]
          });
        }
        if (u.includes('user.status')) {
          return mockResponse({
            status: 'OK',
            result: [
              { id: 103, creationTimeSeconds: 1700000300, verdict: 'OK', programmingLanguage: 'GNU C++20', problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['greedy'] } },
              { id: 102, creationTimeSeconds: 1700000200, verdict: 'OK', programmingLanguage: 'GNU C++20', problem: { contestId: 1900, index: 'A', name: 'Cover in Water', rating: 800, tags: ['greedy'] } },
              { id: 101, creationTimeSeconds: 1700000100, verdict: 'WRONG_ANSWER', programmingLanguage: 'Python 3', problem: { contestId: 1900, index: 'B', name: 'Laura and Operations', rating: 1500, tags: ['dp'] } }
            ]
          });
        }
        if (u.includes('user.rating')) {
          return mockResponse({
            status: 'OK',
            result: [
              { contestId: 1900, contestName: 'Codeforces Round 911', rank: 1, oldRating: 3750, newRating: 3800, ratingUpdateTimeSeconds: 1700000500 }
            ]
          });
        }
        return mockResponse({}, 404);
      }) as any;

      const data = await collector.fetchProfile('tourist');
      expect(data.rating).toBe(3800);
      expect(data.highest_rating).toBe(3979);
      expect(data.current_rank).toBe('legendary grandmaster');
      expect(data.max_rank).toBe('legendary grandmaster');
      expect(data.total_solved).toBe(1); // 1900-A counted once
      expect(data.accepted_submissions).toBe(2);
      expect(data.total_submissions).toBe(3);
      expect(data.accuracy).toBe(66.7);
      expect(data.sync_cursor).toBe('103');
      expect(data.contest_count).toBe(1);
    });

    it('stops incremental pagination when reaching syncCursor', async () => {
      const collector = new CodeforcesCollector();
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('user.info')) {
          return mockResponse({ status: 'OK', result: [{ handle: 'cf_user', rating: 1500, maxRating: 1600, rank: 'specialist', maxRank: 'expert' }] });
        }
        if (u.includes('user.status')) {
          return mockResponse({
            status: 'OK',
            result: [
              { id: 205, creationTimeSeconds: 1700000500, verdict: 'OK', programmingLanguage: 'GNU C++20', problem: { contestId: 1901, index: 'B', name: 'New', rating: 1300, tags: ['math'] } },
              { id: 200, creationTimeSeconds: 1700000000, verdict: 'OK', programmingLanguage: 'GNU C++20', problem: { contestId: 1901, index: 'A', name: 'Old', rating: 800, tags: ['greedy'] } }
            ]
          });
        }
        if (u.includes('user.rating')) return mockResponse({ status: 'OK', result: [] });
        return mockResponse({}, 404);
      }) as any;

      const data = await collector.fetchProfile('cf_user', { syncCursor: '200' });
      expect(data.total_submissions).toBe(1); // Only id 205 processed; id 200 stopped
      expect(data.total_solved).toBe(1);
      expect(data.sync_cursor).toBe('205');
      expect(data.data_completeness?.incremental).toBe(true);
    });

    it('handles API timeout gracefully', async () => {
      const collector = new CodeforcesCollector();
      globalThis.fetch = vi.fn(async () => {
        const err: any = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      }) as any;

      expect(await collector.validateUsername('tourist')).toBe(false);
    });
  });

  describe('3. AtCoder Ownership Verification & Security', () => {
    it('verifies AtCoder ownership when Affiliation contains exact challenge token', async () => {
      const adapter = new AtCoderVerificationAdapter();
      const token = 'CP-1234567890ABCDEF1234567890ABCDEF';

      globalThis.fetch = vi.fn(async (url: any) => {
        if (String(url).includes('/users/rng_58')) {
          return mockResponse(`
            <html>
              <body>
                <a href="/users/rng_58">rng_58</a>
                <table class="dl-table">
                  <tr><th>Affiliation</th><td>${token}</td></tr>
                </table>
              </body>
            </html>
          `);
        }
        return mockResponse('Not Found', 404);
      }) as any;

      const ok = await adapter.verifyToken('rng_58', token);
      expect(ok.verified).toBe(true);
      expect(ok.field_checked).toBe('Affiliation');

      const wrongToken = await adapter.verifyToken('rng_58', 'CP-FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF');
      expect(wrongToken.verified).toBe(false);
    });

    it('enforces challenge expiry, replay prevention, and duplicate claim blocking in VerificationService', async () => {
      const db = getDb();
      const now = new Date().toISOString();
      db.prepare(`INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run('user_a', 'User A', 'a@test.com', now, now);
      db.prepare(`INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run('user_b', 'User B', 'b@test.com', now, now);

      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) return mockResponse({ count: 0, rank: 0 });
        if (u.includes('/user/submissions')) return mockResponse([]);
        if (u.includes('/users/atcoder_owner')) {
          return mockResponse(`<html><body><a href="/users/atcoder_owner">atcoder_owner</a><table class="dl-table"><tr><th>Affiliation</th><td>NONE</td></tr></table></body></html>`);
        }
        return mockResponse({}, 404);
      }) as any;

      const vs = new VerificationService();
      const challenge = await vs.startVerification('user_a', 'atcoder', 'atcoder_owner');
      expect(challenge.token).toMatch(/^CP-[A-F0-9]{32}$/);

      // Now mock profile containing the exact token
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) return mockResponse({ count: 0, rank: 0 });
        if (u.includes('/user/submissions')) return mockResponse([]);
        if (u.includes('/users/atcoder_owner')) {
          return mockResponse(`<html><body><a href="/users/atcoder_owner">atcoder_owner</a><table class="dl-table"><tr><th>Affiliation</th><td>${challenge.token}</td></tr></table></body></html>`);
        }
        return mockResponse({}, 404);
      }) as any;

      const confirm = await vs.confirmVerification('user_a', 'atcoder', challenge.token);
      expect(confirm.verified).toBe(true);

      // Replay attempt should fail
      await expect(vs.confirmVerification('user_a', 'atcoder', challenge.token)).rejects.toThrow(/No active verification challenge/);

      // User B claiming same verified account must fail
      await expect(vs.startVerification('user_b', 'atcoder', 'atcoder_owner')).rejects.toThrow(/already linked and verified/);
    });
  });

  describe('4. SyncService & Regression Checks', () => {
    it('preserves valid statistics on sync failure and isolates platform failures', async () => {
      const db = getDb();
      const now = new Date().toISOString();
      const userId = 'user_sync_test';
      db.prepare(`INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(userId, 'Sync Tester', 'sync@test.com', now, now);

      // Seed verified AtCoder + Codeforces accounts
      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
        VALUES (?, ?, 'atcoder', 'ac_user', 'https://atcoder.jp/users/ac_user', 'connected', 1, ?, ?, ?)
      `).run(crypto.randomUUID(), userId, now, now, now);

      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
        VALUES (?, ?, 'codeforces', 'cf_user', 'https://codeforces.com/profile/cf_user', 'connected', 1, ?, ?, ?)
      `).run(crypto.randomUUID(), userId, now, now, now);

      // First sync succeeds for both
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp/users/ac_user/history/json')) {
          return mockResponse([{ IsRated: true, Place: 5, OldRating: 1000, NewRating: 1200, Performance: 1500, ContestScreenName: 'abc310.contest.atcoder.jp', ContestNameEn: 'ABC 310', EndTime: '2026-02-01T12:00:00Z' }]);
        }
        if (u.includes('/ac_rank')) return mockResponse({ count: 10, rank: 1000 });
        if (u.includes('/user/submissions')) return mockResponse([{ id: 1, epoch_second: 1700000000, problem_id: 'abc310_a', contest_id: 'abc310', user_id: 'ac_user', language: 'C++', point: 100, length: 100, result: 'AC' }]);
        if (u.includes('user.info')) return mockResponse({ status: 'OK', result: [{ handle: 'cf_user', rating: 1600, maxRating: 1650, rank: 'expert', maxRank: 'expert' }] });
        if (u.includes('user.status')) return mockResponse({ status: 'OK', result: [{ id: 1, creationTimeSeconds: 1700000000, verdict: 'OK', programmingLanguage: 'C++', problem: { contestId: 1910, index: 'A', name: 'Test', rating: 900, tags: ['math'] } }] });
        if (u.includes('user.rating')) return mockResponse({ status: 'OK', result: [] });
        return mockResponse({}, 404);
      }) as any;

      const syncService = new SyncService();
      const firstRun = await syncService.syncAll(userId);
      expect(firstRun.atcoder.success).toBe(true);
      expect(firstRun.codeforces.success).toBe(true);

      // Second sync: AtCoder fails with 500, Codeforces still succeeds!
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp')) return mockResponse('Internal Server Error', 500);
        if (u.includes('user.info')) return mockResponse({ status: 'OK', result: [{ handle: 'cf_user', rating: 1620, maxRating: 1650, rank: 'expert', maxRank: 'expert' }] });
        if (u.includes('user.status')) return mockResponse({ status: 'OK', result: [] });
        if (u.includes('user.rating')) return mockResponse({ status: 'OK', result: [] });
        return mockResponse({}, 404);
      }) as any;

      const secondRun = await syncService.syncAll(userId);
      expect(secondRun.atcoder.success).toBe(false);
      expect(secondRun.codeforces.success).toBe(true);

      // Verify previously valid AtCoder snapshot & highest_rating were preserved
      const ps = new PlatformService();
      const platforms = await ps.getPlatformAccountsWithStats(userId);
      const ac = platforms.find(p => p.platform === 'atcoder');
      expect(ac?.stats?.total_solved).toBe(10);
      expect(ac?.stats?.rating).toBe(1200);
      expect(ac?.highest_rating).toBe(1200);

      // Verify AnalyticsService overview & contests
      const analytics = new AnalyticsService();
      const contests = await analytics.getContests(userId);
      expect(contests.length).toBeGreaterThanOrEqual(1);
    });

    it('preserves URL extraction and all 5 platforms in PlatformService', async () => {
      expect(extractUsername('atcoder', 'https://atcoder.jp/users/tourist')).toBe('tourist');
      expect(extractUsername('codeforces', 'https://codeforces.com/profile/tourist')).toBe('tourist');
      expect(extractUsername('leetcode', 'https://leetcode.com/u/neal_wu/')).toBe('neal_wu');
      expect(extractUsername('codechef', 'https://www.codechef.com/users/gennady_korotkevich')).toBe('gennady_korotkevich');
      expect(extractUsername('geeksforgeeks', 'https://www.geeksforgeeks.org/profile/user123')).toBe('user123');

      expect(getCanonicalProfileUrl('atcoder', 'tourist')).toBe('https://atcoder.jp/users/tourist');

      const ps = new PlatformService();
      const list = await ps.getPlatformAccountsWithStats('user_default');
      expect(list.map(p => p.platform)).toEqual(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']);
    });
  });

  describe('5. AtCoder Problem Index Classification & Aggregation', () => {
    it('classifies uppercase, lowercase, multi-contest, and Other AtCoder identifiers accurately', () => {
      expect(classifyAtCoderProblemIndex('ABC449_A')).toBe('AtCoder A');
      expect(classifyAtCoderProblemIndex('ABC449_B')).toBe('AtCoder B');
      expect(classifyAtCoderProblemIndex('ABC449_C')).toBe('AtCoder C');
      expect(classifyAtCoderProblemIndex('ABC450_B')).toBe('AtCoder B');
      expect(classifyAtCoderProblemIndex('ABC442_D')).toBe('AtCoder D');
      expect(classifyAtCoderProblemIndex('abc449_a')).toBe('AtCoder A');
      expect(classifyAtCoderProblemIndex('arc160_e')).toBe('AtCoder E');
      expect(classifyAtCoderProblemIndex('agc060_f')).toBe('AtCoder F');
      expect(classifyAtCoderProblemIndex('ahc030_g')).toBe('AtCoder G');
      expect(classifyAtCoderProblemIndex('abc300_h')).toBe('AtCoder H');
      expect(classifyAtCoderProblemIndex('https://atcoder.jp/contests/abc449/tasks/abc449_c')).toBe('AtCoder C');

      // Non-standard / unclassifiable formats -> Other (never guesses)
      expect(classifyAtCoderProblemIndex('abc001_1')).toBe('Other');
      expect(classifyAtCoderProblemIndex('typical90_bz')).toBe('Other');
      expect(classifyAtCoderProblemIndex('tdpc_contest')).toBe('Other');
      expect(classifyAtCoderProblemIndex('abc300_ex')).toBe('Other');
      expect(classifyAtCoderProblemIndex('custom_problem')).toBe('Other');
      expect(classifyAtCoderProblemIndex('')).toBe('Other');
      expect(classifyAtCoderProblemIndex(null)).toBe('Other');
    });

    it('aggregates unique verified AtCoder problem counts, excludes unverified/other platforms, and updates after sync', async () => {
      const db = getDb();
      const now = new Date().toISOString();
      const userId = 'user_ac_idx';
      db.prepare(`INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(userId, 'AtCoder Index User', 'acidx@test.com', now, now);

      // Verified AtCoder account
      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
        VALUES (?, ?, 'atcoder', 'ac_idx_user', 'https://atcoder.jp/users/ac_idx_user', 'connected', 1, ?, ?, ?)
      `).run(crypto.randomUUID(), userId, now, now, now);

      // Verified Codeforces account (should be excluded from AtCoder counts)
      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, created_at, updated_at)
        VALUES (?, ?, 'codeforces', 'cf_idx_user', 'https://codeforces.com/profile/cf_idx_user', 'connected', 1, ?, ?, ?)
      `).run(crypto.randomUUID(), userId, now, now, now);

      // First sync with duplicate AC submissions, multiple contests, and an "Other" format
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp/users/ac_idx_user/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) return mockResponse({ count: 4, rank: 100 });
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 1, epoch_second: 1700000001, problem_id: 'abc449_a', contest_id: 'abc449', user_id: 'ac_idx_user', language: 'C++', point: 100, length: 100, result: 'AC' },
            { id: 2, epoch_second: 1700000002, problem_id: 'abc449_a', contest_id: 'abc449', user_id: 'ac_idx_user', language: 'C++', point: 100, length: 100, result: 'AC' }, // duplicate
            { id: 3, epoch_second: 1700000003, problem_id: 'abc450_a', contest_id: 'abc450', user_id: 'ac_idx_user', language: 'C++', point: 100, length: 100, result: 'AC' },
            { id: 4, epoch_second: 1700000004, problem_id: 'ABC449_B', contest_id: 'abc449', user_id: 'ac_idx_user', language: 'C++', point: 200, length: 100, result: 'AC' },
            { id: 5, epoch_second: 1700000005, problem_id: 'typical90_bz', contest_id: 'typical90', user_id: 'ac_idx_user', language: 'C++', point: 200, length: 100, result: 'AC' }
          ]);
        }
        return mockResponse({}, 404);
      }) as any;

      const syncService = new SyncService();
      await syncService.syncPlatform(userId, 'atcoder');

      // Also insert a Codeforces problem to confirm it doesn't leak into AtCoder counts
      db.prepare(`INSERT OR IGNORE INTO problems (id, platform, external_problem_id, title, difficulty, topic, created_at) VALUES (?, 'codeforces', '1900-A', 'A. Test', 'Easy', 'Greedy', ?)`).run('codeforces_1900-A', now);
      db.prepare(`INSERT INTO user_problems (id, user_id, problem_id, solved_at, first_seen_at) VALUES (?, ?, ?, ?, ?)`).run('cf_solve_1', userId, 'codeforces_1900-A', now, now);

      const analytics = new AnalyticsService();
      const firstAgg = await analytics.getAtCoderIndexCounts(userId);
      expect(firstAgg.total).toBe(4);
      expect(firstAgg.categories).toEqual([
        { category: 'AtCoder A', count: 2 },
        { category: 'AtCoder B', count: 1 },
        { category: 'Other', count: 1 }
      ]);
      // Sum of categories reconciles with total
      expect(firstAgg.categories.reduce((s, c) => s + c.count, 0)).toBe(firstAgg.total);

      // Recent activity exposes external_problem_id and atcoder_category
      const recent = await analytics.getRecentActivity(userId, 50);
      const acProblems = recent.filter(r => r.platform === 'atcoder');
      expect(acProblems).toHaveLength(4);
      expect(acProblems.find(p => p.external_problem_id === 'ABC449_B')?.atcoder_category).toBe('AtCoder B');

      // Subsequent sync adds an AtCoder C problem -> counts update dynamically
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp/users/ac_idx_user/history/json')) return mockResponse([]);
        if (u.includes('/ac_rank')) return mockResponse({ count: 5, rank: 90 });
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 6, epoch_second: 1700000010, problem_id: 'abc451_c', contest_id: 'abc451', user_id: 'ac_idx_user', language: 'C++', point: 300, length: 120, result: 'AC' }
          ]);
        }
        return mockResponse({}, 404);
      }) as any;

      await syncService.syncPlatform(userId, 'atcoder');
      const secondAgg = await analytics.getAtCoderIndexCounts(userId);
      expect(secondAgg.total).toBe(5);
      expect(secondAgg.categories).toEqual([
        { category: 'AtCoder A', count: 2 },
        { category: 'AtCoder B', count: 1 },
        { category: 'AtCoder C', count: 1 },
        { category: 'Other', count: 1 }
      ]);

      // Unverified account problems must be excluded
      db.prepare(`UPDATE platform_accounts SET is_verified = 0 WHERE user_id = ? AND platform = 'atcoder'`).run(userId);
      const unverifiedAgg = await analytics.getAtCoderIndexCounts(userId);
      expect(unverifiedAgg.total).toBe(0);
      expect(unverifiedAgg.categories).toEqual([]);
    });

    it('isolates rating endpoint HTTP 403 and preserves previously stored rating in SyncService', async () => {
      const db = getDb();
      const now = new Date().toISOString();
      const userId = 'user_ac_403_preserve';
      db.prepare(`INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(userId, 'AC 403 User', 'ac403@test.com', now, now);

      const accId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, is_verified, verified_at, highest_rating, contest_count, created_at, updated_at)
        VALUES (?, ?, 'atcoder', 'Pragadheeshwar', 'https://atcoder.jp/users/Pragadheeshwar', 'connected', 1, ?, 1250, 3, ?, ?)
      `).run(accId, userId, now, now, now);

      db.prepare(`
        INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, rating, highest_rating, contest_count, current_streak, longest_streak, total_submissions, active_days, recorded_at)
        VALUES (?, ?, ?, 'atcoder', 70, 50, 20, 0, 1100, 1250, 3, 1, 4, 100, 10, ?)
      `).run(crypto.randomUUID(), accId, userId, now);

      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('atcoder.jp/users/Pragadheeshwar/history/json')) return mockResponse('Forbidden', 403);
        if (u.includes('/ac_rank')) return mockResponse({ count: 75, rank: 82980 });
        if (u.includes('/streak_rank')) return mockResponse({ count: 4, rank: 62697 });
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 10, epoch_second: 1700000100, problem_id: 'abc449_a', contest_id: 'abc449', user_id: 'Pragadheeshwar', language: 'C++', point: 100, length: 100, result: 'AC' }
          ]);
        }
        return mockResponse({}, 404);
      }) as any;

      const syncService = new SyncService();
      const res = await syncService.syncPlatform(userId, 'atcoder');
      expect(res.success).toBe(true);
      expect(res.data?.data_completeness?.history_available).toBe(false);
      expect(res.data?.data_completeness?.history_status).toBe(403);
      expect(res.data?.data_completeness?.data_source).toBe('kenkoooo_v3');

      const ps = new PlatformService();
      const platforms = await ps.getPlatformAccountsWithStats(userId);
      const ac = platforms.find(p => p.platform === 'atcoder');
      expect(ac?.stats?.total_solved).toBe(75);
      expect(ac?.stats?.rating).toBe(1100);
      expect(ac?.highest_rating).toBe(1250);
      expect(ac?.contest_count).toBe(3);
    });

    it('verifies AtCoder ownership via Kenkoooo practice_1 CE submission when atcoder.jp returns 403', async () => {
      const adapter = new AtCoderVerificationAdapter();
      const token = 'CP-0FC3BCB920CA70DB460EC1C316600443';
      const createdAt = new Date(1700000000 * 1000).toISOString();

      // Rejects replay (submission before challenge createdAt) and wrong verdict
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 1, epoch_second: 1699999999, problem_id: 'practice_1', contest_id: 'practice', user_id: 'Pragadheeshwar', language: 'C++', point: 0, length: 35, result: 'CE' },
            { id: 2, epoch_second: 1700000010, problem_id: 'practice_1', contest_id: 'practice', user_id: 'Pragadheeshwar', language: 'C++', point: 100, length: 35, result: 'AC' }
          ]);
        }
        if (u.includes('atcoder.jp/users/')) return mockResponse('Forbidden', 403);
        return mockResponse({}, 404);
      }) as any;

      const failRes = await adapter.verifyToken('Pragadheeshwar', token, createdAt);
      expect(failRes.verified).toBe(false);

      // Accepts post-challenge CE submission on practice_1 with exact token length
      globalThis.fetch = vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/user/submissions')) {
          return mockResponse([
            { id: 3, epoch_second: 1700000020, problem_id: 'practice_1', contest_id: 'practice', user_id: 'Pragadheeshwar', language: 'Text', point: 0, length: 35, result: 'CE' }
          ]);
        }
        return mockResponse({}, 404);
      }) as any;

      const okRes = await adapter.verifyToken('Pragadheeshwar', token, createdAt);
      expect(okRes.verified).toBe(true);
      expect(okRes.field_checked).toBe('Kenkoooo practice_1 Verification Submission');
    });

    it('serves GET /api/problems/atcoder-categories over HTTP with auth', async () => {
      const app = createApp();
      const server = app.listen(0);
      const port = (server.address() as any).port;

      try {
        const email = `ac_http_${Date.now()}@test.com`;
        const regRes = await fetch(`http://localhost:${port}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'AC HTTP', email, password: 'Password123!Secure15' })
        });
        expect(regRes.status).toBe(201);
        const regJson: any = await regRes.json();
        const token = regJson.data.token;

        const res = await fetch(`http://localhost:${port}/api/problems/atcoder-categories`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        expect(res.status).toBe(200);
        const json: any = await res.json();
        expect(json.success).toBe(true);
        expect(json.data).toEqual({ total: 0, categories: [] });
      } finally {
        server.close();
      }
    });
  });
});
