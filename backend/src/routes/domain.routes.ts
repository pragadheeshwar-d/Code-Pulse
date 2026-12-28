import { Router, Response } from 'express';
import { AuthenticatedRequest, resolveAuth, requireAuth } from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { PlatformService } from '../services/platform.service.js';
import { getDb } from '../db/database.js';
import { fetchGitHubUserProfile, fetchGitHubContributions } from '../utils/github.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

const router = Router();
const analyticsService = new AnalyticsService();
const platformService = new PlatformService();

router.use(resolveAuth);
const getUserId = (req: AuthenticatedRequest): string => {
  if (!req.userId) {
    throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
  }
  return req.userId;
};

/**
 * GET /api/users - Get current user profile and settings
 */
router.get('/users', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = getUserId(req);
  if (isPostgresEnabled()) {
    const user = (await postgresAdapter.query(
      'SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = $1',
      [userId]
    )).rows[0];
    const settings = (await postgresAdapter.query(
      'SELECT * FROM user_settings WHERE user_id = $1',
      [userId]
    )).rows[0];
    res.json({ success: true, data: { user, settings } });
    return;
  }
  const db = getDb();
  const user = db.prepare('SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId);
  const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  res.json({ success: true, data: { user, settings } });
});

/**
 * GET /api/users/profile - Alias for profile
 */
router.get('/users/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = getUserId(req);
  if (isPostgresEnabled()) {
    const user = (await postgresAdapter.query(
      'SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = $1',
      [userId]
    )).rows[0];
    const settings = (await postgresAdapter.query(
      'SELECT * FROM user_settings WHERE user_id = $1',
      [userId]
    )).rows[0];
    res.json({ success: true, data: { user, settings } });
    return;
  }
  const db = getDb();
  const user = db.prepare('SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId);
  const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  res.json({ success: true, data: { user, settings } });
});

/**
 * GET /api/streaks - Dedicated streak & consistency metrics
 */
router.get('/streaks', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const overview = await analyticsService.getDashboardOverview(userId);
    res.json({
      success: true,
      data: {
        current_streak: overview.current_streak || 0,
        longest_streak: overview.longest_streak || 0,
        active_days: overview.active_days || 0,
        total_submissions: overview.total_submissions || 0,
        has_data: overview.has_data,
        last_synced_at: overview.last_synced_at
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/progress - Dedicated progress timeline & cumulative growth
 */
router.get('/progress', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const period = (req.query.period as string) || '30d';
    const timeline = await analyticsService.getProblemsSolvedHistory(userId, period);
    const difficulty = await analyticsService.getDifficultyDistribution(userId);
    res.json({
      success: true,
      data: {
        period,
        timeline,
        difficulty
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/leetcode - Direct LeetCode platform metrics
 */
router.get('/leetcode', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    const leetcode = platforms.find(p => p.platform === 'leetcode') || null;
    res.json({ success: true, data: leetcode });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/codechef - Direct CodeChef platform metrics
 */
router.get('/codechef', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    const codechef = platforms.find(p => p.platform === 'codechef') || null;
    res.json({ success: true, data: codechef });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/gfg - Direct GeeksforGeeks platform metrics
 */
router.get('/gfg', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    const gfg = platforms.find(p => p.platform === 'geeksforgeeks') || null;
    res.json({ success: true, data: gfg });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/codeforces - Direct Codeforces platform metrics
 */
router.get('/codeforces', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    const codeforces = platforms.find(p => p.platform === 'codeforces') || null;
    res.json({ success: true, data: codeforces });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/atcoder - Direct AtCoder platform metrics
 */
router.get('/atcoder', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    const atcoder = platforms.find(p => p.platform === 'atcoder') || null;
    res.json({ success: true, data: atcoder });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/github - GitHub integration & status
 * Queries public GitHub user events or OAuth credentials if configured
 */
router.get('/github', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    let username = (req.query.username as string)?.trim();

    if (!username && userId) {
      const stored = isPostgresEnabled()
        ? (await postgresAdapter.query(
            "SELECT username FROM platform_accounts WHERE user_id = $1 AND platform = 'github' AND connected = 1",
            [userId]
          )).rows[0] as { username: string } | undefined
        : getDb().prepare(
            "SELECT username FROM platform_accounts WHERE user_id = ? AND platform = 'github' AND connection_status = 'connected'"
          ).get(userId) as { username: string } | undefined;
      if (stored?.username) {
        username = stored.username;
      }
    }

    if (!username) {
      username = process.env.GITHUB_USERNAME || '';
    }

    const clientId = process.env.GITHUB_CLIENT_ID;
    
    if (!username && !clientId) {
      res.json({
        success: true,
        data: {
          configured: false,
          connected: false,
          oauth_supported: !!clientId,
          message: 'Provide ?username=<handle> or connect your GitHub account'
        }
      });
      return;
    }

    if (username) {
      const ghResult = await fetchGitHubUserProfile(username);

      if (!ghResult.ok) {
        res.json({
          success: true,
          data: {
            configured: true,
            username,
            connected: false,
            error: ghResult.error,
            code: ghResult.code
          }
        });
        return;
      }

      const ghData = ghResult.data;
      const contributionsData = await fetchGitHubContributions(ghData.login);
      res.json({
        success: true,
        data: {
          configured: true,
          connected: true,
          username: ghData.login,
          profile_url: ghData.html_url,
          public_repos: ghData.public_repos,
          followers: ghData.followers,
          following: ghData.following,
          public_gists: ghData.public_gists,
          avatar_url: ghData.avatar_url,
          bio: ghData.bio,
          total_contributions: contributionsData?.totalContributions ?? null,
          contributions: contributionsData?.days ?? []
        }
      });
      return;
    }

    res.json({
      success: true,
      data: {
        configured: true,
        oauth_supported: true,
        login_url: `https://github.com/login/oauth/authorize?client_id=${clientId}&scope=read:user`
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/github/connect - Connect or update GitHub handle for current user
 */
router.post('/github/connect', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const { username } = req.body || {};
    if (!username || typeof username !== 'string' || !username.trim()) {
      res.status(400).json({ success: false, error: 'Valid GitHub username is required' });
      return;
    }

    const cleanUsername = username.trim().replace(/^@+/, '');
    const ghResult = await fetchGitHubUserProfile(cleanUsername);

    if (!ghResult.ok) {
      if (ghResult.retryAfterSeconds !== undefined) {
        res.setHeader('Retry-After', String(ghResult.retryAfterSeconds));
      }
      res.status(ghResult.httpStatus).json({
        success: false,
        error: ghResult.error,
        code: ghResult.code
      });
      return;
    }

    const ghData = ghResult.data;
    const contributionsData = await fetchGitHubContributions(ghData.login);
    const db = isPostgresEnabled() ? (null as any) : getDb();
    const now = new Date().toISOString();
    const accountId = `pa_github_${userId}`;
    const profileUrl = ghData.html_url || `https://github.com/${cleanUsername}`;

    await withAuthoritativeTransaction(
      { operationType: 'custom', entityType: 'github-platform-account', entityId: accountId, payload: { userId, platform: 'github', username: cleanUsername, connected: true }, schemaVersion: 1 },
      async (client) => {
        await client.query(
          `INSERT INTO platform_accounts (id, user_id, platform, username, connected, last_synced_at, created_at, updated_at)
           VALUES ($1, $2, 'github', $3, 1, $4, $5, $6)
           ON CONFLICT(user_id, platform) DO UPDATE SET
             username = EXCLUDED.username,
             connected = 1,
             last_synced_at = EXCLUDED.last_synced_at,
             updated_at = EXCLUDED.updated_at`,
          [accountId, userId, cleanUsername, now, now, now]
        );
      },
      () => db.prepare(`
        INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, last_synced_at, created_at, updated_at)
        VALUES (?, ?, 'github', ?, ?, 'connected', ?, ?, ?)
        ON CONFLICT(user_id, platform) DO UPDATE SET
          username = excluded.username,
          profile_url = excluded.profile_url,
          connection_status = 'connected',
          last_synced_at = excluded.last_synced_at,
          updated_at = excluded.updated_at
      `).run(accountId, userId, cleanUsername, profileUrl, now, now, now)
    );

    res.json({
      success: true,
      data: {
        configured: true,
        connected: true,
        username: ghData.login,
        profile_url: profileUrl,
        public_repos: ghData.public_repos,
        followers: ghData.followers,
        following: ghData.following,
        public_gists: ghData.public_gists,
        avatar_url: ghData.avatar_url,
        bio: ghData.bio,
        total_contributions: contributionsData?.totalContributions ?? null,
        contributions: contributionsData?.days ?? []
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * DELETE /api/github - Disconnect GitHub for current user
 */
router.delete('/github', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getUserId(req);
    const db = isPostgresEnabled() ? (null as any) : getDb();
    await withAuthoritativeTransaction(
      { operationType: 'delete', entityType: 'github-platform-account', entityId: userId, payload: { userId, platform: 'github' }, schemaVersion: 1 },
      async (client) => {
        await client.query("DELETE FROM platform_accounts WHERE user_id = $1 AND platform = 'github'", [userId]);
      },
      () => db.prepare("DELETE FROM platform_accounts WHERE user_id = ? AND platform = 'github'").run(userId)
    );
    res.json({ success: true, data: { disconnected: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

export default router;
