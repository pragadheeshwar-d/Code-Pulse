import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import {
  SCORING_VERSION,
  computeLeaderboardScores,
  normalizePlatformRating
} from '../src/services/leaderboard.scoring.js';
import { LeaderboardService } from '../src/services/leaderboard.service.js';

describe('Leaderboard Scoring Engine & API Integration', () => {
  let app: any;
  let server: any;
  let port: number;

  const registerUser = async (
    name: string,
    emailPrefix: string,
    opts?: { country?: string; college?: string; username?: string }
  ) => {
    const uniqueEmail = `${Date.now()}_${Math.random().toString(36).slice(2)}_${emailPrefix}@example.com`;
    const res = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email: uniqueEmail, password: 'StrongPassword123!' })
    });
    const json = await res.json();
    const userId = json.data?.user?.id || json.data?.userId;
    const token = json.data?.token;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    if (opts && (opts.country || opts.college || opts.username)) {
      await fetch(`http://localhost:${port}/api/leaderboard/preferences`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          country: opts.country,
          college: opts.college,
          username: opts.username
        })
      });
    }

    return { userId, token, headers };
  };

  const seedPlatform = (params: {
    userId: string;
    platform: 'leetcode' | 'codechef' | 'codeforces' | 'geeksforgeeks' | 'atcoder';
    handle: string;
    verified?: number;
    totalSolved?: number;
    easySolved?: number;
    mediumSolved?: number;
    hardSolved?: number;
    rating?: number | null;
    highestRating?: number | null;
    currentStreak?: number;
    longestStreak?: number;
    activeDays?: number;
    contestCount?: number;
  }) => {
    const db = getDb();
    const accountId = `pa_${params.userId}_${params.platform}`;
    const verified = params.verified ?? 1;
    db.prepare(`
      INSERT OR REPLACE INTO platform_accounts
        (id, user_id, platform, username, profile_url, is_verified, connection_status, last_synced_at, highest_rating, contest_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'connected', datetime('now'), ?, ?, datetime('now'), datetime('now'))
    `).run(
      accountId,
      params.userId,
      params.platform,
      params.handle,
      `https://${params.platform}.com/${params.handle}`,
      verified,
      params.highestRating ?? params.rating ?? null,
      params.contestCount ?? 0
    );

    db.prepare(`
      INSERT OR REPLACE INTO stat_snapshots
        (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved,
         rating, highest_rating, current_streak, longest_streak, active_days, contest_count, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      `ss_${accountId}`,
      accountId,
      params.userId,
      params.platform,
      params.totalSolved ?? 0,
      params.easySolved ?? 0,
      params.mediumSolved ?? 0,
      params.hardSolved ?? 0,
      params.rating ?? null,
      params.highestRating ?? params.rating ?? null,
      params.currentStreak ?? 0,
      params.longestStreak ?? params.currentStreak ?? 0,
      params.activeDays ?? 0,
      params.contestCount ?? 0
    );
  };

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'leaderboard_test_secret_min_32_characters_ok';
    initializeDatabase();
    app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  describe('Pure Scoring Engine', () => {
    it('returns zero scores for empty platform data without inventing marks', () => {
      const result = computeLeaderboardScores({
        platforms: [],
        deduplicatedProblemCount: 0,
        monthlySolvedCount: 0,
        weeklySolvedCount: 0
      });
      expect(result.scoringVersion).toBe(SCORING_VERSION);
      expect(result.overallScore).toBe(0);
      expect(result.problemSolvingScore).toBe(0);
      expect(result.contestScore).toBe(0);
      expect(result.consistencyScore).toBe(0);
      expect(result.difficultyScore).toBe(0);
      expect(result.improvementScore).toBe(0);
      expect(result.verifiedProblemsCount).toBe(0);
    });

    it('normalizes ratings fairly across different platform scales', () => {
      // 1600 on Codeforces (Expert) > 1600 on LeetCode (Knight/baseline ~1500)
      const cf1600 = normalizePlatformRating('codeforces', 1600);
      const lc1600 = normalizePlatformRating('leetcode', 1600);
      const ac1600 = normalizePlatformRating('atcoder', 1600);
      const cc1600 = normalizePlatformRating('codechef', 1600);
      expect(cf1600).toBeGreaterThan(lc1600);
      expect(ac1600).toBeGreaterThan(cf1600);
      expect(cc1600).toBeGreaterThanOrEqual(0);
      expect(normalizePlatformRating('leetcode', null)).toBeNull();
    });

    it('avoids double-counting duplicate problems across platforms', () => {
      const result = computeLeaderboardScores({
        platforms: [
          {
            platform: 'leetcode',
            totalSolved: 120,
            easySolved: 60,
            mediumSolved: 50,
            hardSolved: 10,
            rating: 1750,
            highestRating: 1800,
            currentStreak: 12,
            longestStreak: 20,
            activeDays: 45,
            contestCount: 8
          },
          {
            platform: 'codeforces',
            totalSolved: 80,
            easySolved: 40,
            mediumSolved: 30,
            hardSolved: 10,
            rating: 1500,
            highestRating: 1550,
            currentStreak: 5,
            longestStreak: 10,
            activeDays: 30,
            contestCount: 10
          }
        ],
        // Suppose user_problems tracked 150 unique deduplicated problems out of 200 raw
        deduplicatedProblemCount: 150,
        monthlySolvedCount: 25,
        weeklySolvedCount: 7
      });

      // Should not double-count deduplicatedProblemCount (150) on top of snapshotTotalSolved (200) -> 200, not 350
      expect(result.verifiedProblemsCount).toBe(200);
      expect(result.overallScore).toBeGreaterThan(0);
      expect(result.overallScore).toBeLessThanOrEqual(100);
    });
  });

  describe('Security, Exclusion, and Visibility Rules', () => {
    it('enforces authentication on private leaderboard endpoints', async () => {
      const endpoints = [
        { method: 'GET', path: '/api/leaderboard/me' },
        { method: 'GET', path: '/api/leaderboard/friends' },
        { method: 'PATCH', path: '/api/leaderboard/preferences' },
        { method: 'POST', path: '/api/leaderboard/refresh' },
        { method: 'POST', path: '/api/leaderboard/follow/alice' }
      ];

      for (const ep of endpoints) {
        const res = await fetch(`http://localhost:${port}${ep.path}`, { method: ep.method });
        expect(res.status).toBe(401);
      }
    });

    it('excludes unverified, private, and suspended accounts from rankings', async () => {
      const verifiedPublic = await registerUser('Alice Verified', 'alice', {
        username: 'alice_v',
        country: 'India',
        college: 'IIT Delhi'
      });
      const unverified = await registerUser('Bob Unverified', 'bob', { username: 'bob_u' });
      const privateUser = await registerUser('Carol Private', 'carol', { username: 'carol_p' });
      const suspendedUser = await registerUser('Dave Suspended', 'dave', { username: 'dave_s' });

      seedPlatform({
        userId: verifiedPublic.userId,
        platform: 'leetcode',
        handle: 'alice_lc',
        verified: 1,
        totalSolved: 250,
        mediumSolved: 150,
        hardSolved: 40,
        rating: 1900,
        currentStreak: 15,
        activeDays: 80,
        contestCount: 12
      });
      seedPlatform({
        userId: unverified.userId,
        platform: 'leetcode',
        handle: 'bob_lc',
        verified: 0,
        totalSolved: 999,
        rating: 2500
      });
      seedPlatform({
        userId: privateUser.userId,
        platform: 'leetcode',
        handle: 'carol_lc',
        verified: 1,
        totalSolved: 500,
        rating: 2200
      });
      seedPlatform({
        userId: suspendedUser.userId,
        platform: 'leetcode',
        handle: 'dave_lc',
        verified: 1,
        totalSolved: 700,
        rating: 2300
      });

      // Mark Carol private and Dave suspended
      await fetch(`http://localhost:${port}/api/leaderboard/preferences`, {
        method: 'PATCH',
        headers: privateUser.headers,
        body: JSON.stringify({ visibility: 'private' })
      });
      getDb().prepare(`UPDATE users SET status = 'suspended' WHERE id = ?`).run(suspendedUser.userId);

      // Refresh leaderboard
      const refreshRes = await fetch(`http://localhost:${port}/api/leaderboard/refresh`, {
        method: 'POST',
        headers: verifiedPublic.headers
      });
      expect(refreshRes.status).toBe(200);

      const globalRes = await fetch(`http://localhost:${port}/api/leaderboard/global`);
      const globalJson = await globalRes.json();
      expect(globalJson.success).toBe(true);
      expect(globalJson.data.items.length).toBe(1);
      expect(globalJson.data.items[0].username).toBe('alice_v');

      // Private developer detail must return 404 to anonymous/other users
      const carolDetail = await fetch(`http://localhost:${port}/api/leaderboard/developer/carol_p`);
      expect(carolDetail.status).toBe(404);
    });
  });

  describe('Categories, Filters, Pagination, Rank Movement & Friends', () => {
    it('computes distinct category rankings, filters, pagination, history, and friends', async () => {
      const alice = await registerUser('Alice Coder', 'alice2', {
        username: 'alice_top',
        country: 'India',
        college: 'IIT Bombay'
      });
      const bob = await registerUser('Bob Streaker', 'bob2', {
        username: 'bob_streak',
        country: 'USA',
        college: 'MIT'
      });
      const charlie = await registerUser('Charlie Contest', 'charlie2', {
        username: 'charlie_cf',
        country: 'India',
        college: 'IIT Bombay'
      });

      // Alice: highest problem count
      seedPlatform({
        userId: alice.userId,
        platform: 'leetcode',
        handle: 'alice_lc',
        totalSolved: 600,
        easySolved: 200,
        mediumSolved: 300,
        hardSolved: 100,
        rating: 1850,
        currentStreak: 10,
        longestStreak: 18,
        activeDays: 100,
        contestCount: 10
      });

      // Bob: longest streak
      seedPlatform({
        userId: bob.userId,
        platform: 'geeksforgeeks',
        handle: 'bob_gfg',
        totalSolved: 150,
        easySolved: 100,
        mediumSolved: 40,
        hardSolved: 10,
        rating: 900,
        currentStreak: 65,
        longestStreak: 65,
        activeDays: 90,
        contestCount: 2
      });

      // Charlie: highest contest rating (Codeforces 2100)
      seedPlatform({
        userId: charlie.userId,
        platform: 'codeforces',
        handle: 'charlie_cf',
        totalSolved: 220,
        easySolved: 50,
        mediumSolved: 100,
        hardSolved: 70,
        rating: 2100,
        highestRating: 2150,
        currentStreak: 4,
        longestStreak: 12,
        activeDays: 60,
        contestCount: 35
      });

      // Add monthly/weekly submissions for Charlie so Monthly & Weekly boundaries differ
      const db = getDb();
      db.prepare(`
        INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved)
        VALUES ('da_1', ?, 'codeforces', date('now'), 18)
      `).run(charlie.userId);
      db.prepare(`
        INSERT INTO activity_records (id, user_id, platform, activity_date, problems_solved)
        VALUES ('da_2', ?, 'leetcode', date('now', '-45 days'), 50)
      `).run(alice.userId);

      // Seed prior snapshot for rank movement verification
      db.prepare(`
        INSERT INTO leaderboard_snapshots (id, period_type, period_key, user_id, rank, score, previous_rank, created_at)
        VALUES ('snap_prev_alice', 'global', date('now', '-1 day'), ?, 3, 50.0, 3, datetime('now', '-1 day'))
      `).run(alice.userId);

      new LeaderboardService().recalculateAll();

      // 1. Problem Solvers: Alice should be #1
      const problemsRes = await fetch(`http://localhost:${port}/api/leaderboard/problems`);
      const problemsJson = await problemsRes.json();
      expect(problemsJson.data.items[0].username).toBe('alice_top');

      // 2. Streak Masters: Bob should be #1
      const streaksRes = await fetch(`http://localhost:${port}/api/leaderboard/streaks`);
      const streaksJson = await streaksRes.json();
      expect(streaksJson.data.items[0].username).toBe('bob_streak');

      // 3. Contest Champions: Charlie should be #1
      const contestsRes = await fetch(`http://localhost:${port}/api/leaderboard/contests`);
      const contestsJson = await contestsRes.json();
      expect(contestsJson.data.items[0].username).toBe('charlie_cf');

      // 4. Monthly & Weekly: Charlie has 18 today vs Alice 0 in current month/week
      const monthlyRes = await fetch(`http://localhost:${port}/api/leaderboard/monthly`);
      const monthlyJson = await monthlyRes.json();
      expect(monthlyJson.data.items[0].username).toBe('charlie_cf');

      const weeklyRes = await fetch(`http://localhost:${port}/api/leaderboard/global?period=weekly`);
      const weeklyJson = await weeklyRes.json();
      expect(weeklyJson.data.items[0].username).toBe('charlie_cf');

      // 5. Country & College & Platform & MinProblems & Search filters
      const collegeRes = await fetch(
        `http://localhost:${port}/api/leaderboard/global?country=India&college=${encodeURIComponent('IIT Bombay')}`
      );
      const collegeJson = await collegeRes.json();
      expect(collegeJson.data.pagination.total).toBe(2);

      const gfgRes = await fetch(`http://localhost:${port}/api/leaderboard/global?platform=geeksforgeeks`);
      const gfgJson = await gfgRes.json();
      expect(gfgJson.data.pagination.total).toBe(1);
      expect(gfgJson.data.items[0].username).toBe('bob_streak');

      const minProbRes = await fetch(`http://localhost:${port}/api/leaderboard/global?minProblems=500`);
      const minProbJson = await minProbRes.json();
      expect(minProbJson.data.pagination.total).toBe(1);
      expect(minProbJson.data.items[0].username).toBe('alice_top');

      const searchRes = await fetch(`http://localhost:${port}/api/leaderboard/global?search=charlie`);
      const searchJson = await searchRes.json();
      expect(searchJson.data.pagination.total).toBe(1);
      expect(searchJson.data.items[0].username).toBe('charlie_cf');

      // 6. Pagination
      const page1 = await fetch(`http://localhost:${port}/api/leaderboard/global?page=1&limit=2`);
      const page1Json = await page1.json();
      expect(page1Json.data.items.length).toBe(2);
      expect(page1Json.data.pagination.totalPages).toBe(2);

      const page2 = await fetch(`http://localhost:${port}/api/leaderboard/global?page=2&limit=2`);
      const page2Json = await page2.json();
      expect(page2Json.data.items.length).toBe(1);
      expect(page2Json.data.pagination.page).toBe(2);

      // 7. Personal rank & rank movement
      const meRes = await fetch(`http://localhost:${port}/api/leaderboard/me`, { headers: alice.headers });
      const meJson = await meRes.json();
      expect(meJson.data.ranked).toBe(true);
      expect(meJson.data.global_rank).toBeGreaterThanOrEqual(1);
      expect(meJson.data.college_rank).toBeGreaterThanOrEqual(1);
      expect(meJson.data.country_rank).toBeGreaterThanOrEqual(1);

      // 8. Ranking History (7d / 30d / 90d / all)
      const histRes = await fetch(`http://localhost:${port}/api/leaderboard/history/alice_top?range=30d`);
      const histJson = await histRes.json();
      expect(histJson.data.history.length).toBeGreaterThanOrEqual(1);
      expect(histJson.data.highest_rank).toBeGreaterThanOrEqual(1);

      // 9. Follow / Friends tab
      const followRes = await fetch(`http://localhost:${port}/api/leaderboard/follow/charlie_cf`, {
        method: 'POST',
        headers: alice.headers
      });
      expect(followRes.status).toBe(200);

      const friendsRes = await fetch(`http://localhost:${port}/api/leaderboard/friends`, {
        headers: alice.headers
      });
      const friendsJson = await friendsRes.json();
      const friendUsernames = friendsJson.data.items.map((e: any) => e.username);
      expect(friendUsernames).toContain('alice_top');
      expect(friendUsernames).toContain('charlie_cf');
      expect(friendUsernames).not.toContain('bob_streak');

      // 10. Overview metrics
      const overviewRes = await fetch(`http://localhost:${port}/api/leaderboard/overview`, {
        headers: alice.headers
      });
      const overviewJson = await overviewRes.json();
      expect(overviewJson.data.total_ranked_developers).toBe(3);
      expect(overviewJson.data.total_verified_problems).toBe(970);
      expect(overviewJson.data.current_user_rank).toBeGreaterThanOrEqual(1);
    });
  });
});
