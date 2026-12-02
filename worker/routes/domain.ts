import { Hono } from 'hono';
import { resolveAuth, requireAuth } from '../middleware/auth';
import { AnalyticsService } from '../services/analytics';
import { PlatformService } from '../services/platform';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', resolveAuth);

app.get('/users', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  let user = await db.prepare(
    `SELECT u.id, u.name, u.email, s.theme, s.auto_sync_interval 
     FROM users u LEFT JOIN user_settings s ON u.id = s.user_id WHERE u.id = ?`
  ).bind(userId).first();

  if (!user) {
    user = await db.prepare(
      `SELECT id, name, email FROM "user" WHERE id = ?`
    ).bind(userId).first();
  }

  return c.json({ success: true, data: user });
});

app.get('/users/profile', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  let user = await db.prepare(
    `SELECT u.id, u.name, u.email, s.theme, s.auto_sync_interval 
     FROM users u LEFT JOIN user_settings s ON u.id = s.user_id WHERE u.id = ?`
  ).bind(userId).first();

  if (!user) {
    user = await db.prepare(
      `SELECT id, name, email FROM "user" WHERE id = ?`
    ).bind(userId).first();
  }

  return c.json({ success: true, data: user });
});

app.get('/streaks', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const overview = await analyticsService.getDashboardOverview(userId);
  return c.json({ 
    success: true, 
    data: {
      currentStreak: overview.current_streak,
      maxStreak: overview.longest_streak,
      lastActive: overview.last_synced_at
    } 
  });
});

app.get('/progress', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const [history, difficulty] = await Promise.all([
    analyticsService.getProblemsSolvedHistory(userId, '30d'),
    analyticsService.getDifficultyDistribution(userId)
  ]);
  return c.json({ success: true, data: { history, difficulty } });
});

app.get('/leetcode', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const accounts = await platformService.getPlatformAccountsWithStats(userId);
  const lc = accounts.find(a => a.platform === 'leetcode');
  return c.json({ success: true, data: lc || { connected: false } });
});

app.get('/codechef', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const accounts = await platformService.getPlatformAccountsWithStats(userId);
  const cc = accounts.find(a => a.platform === 'codechef');
  return c.json({ success: true, data: cc || { connected: false } });
});

app.get('/gfg', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const accounts = await platformService.getPlatformAccountsWithStats(userId);
  const gfg = accounts.find(a => a.platform === 'geeksforgeeks');
  return c.json({ success: true, data: gfg || { connected: false } });
});

app.get('/codeforces', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const accounts = await platformService.getPlatformAccountsWithStats(userId);
  const cf = accounts.find(a => a.platform === 'codeforces');
  return c.json({ success: true, data: cf || { connected: false } });
});

app.get('/atcoder', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const accounts = await platformService.getPlatformAccountsWithStats(userId);
  const ac = accounts.find(a => a.platform === 'atcoder');
  return c.json({ success: true, data: ac || { connected: false } });
});

app.get('/github', async (c) => {
  const userId = c.get('userId');
  let username = c.req.query('username')?.trim();

  if (!username && userId) {
    try {
      const stored = await c.env.DB.prepare(
        "SELECT username FROM platform_accounts WHERE user_id = ? AND platform = 'github' AND connection_status = 'connected'"
      ).bind(userId).first<{ username: string }>();
      if (stored?.username) {
        username = stored.username;
      }
    } catch {
      // D1 query fallback
    }
  }

  if (!username) {
    username = c.env.GITHUB_USERNAME || '';
  }

  if (!username) {
    return c.json({ 
      success: true, 
      data: { 
        configured: false,
        connected: false,
        message: 'Provide ?username=<handle> or connect your GitHub account'
      } 
    });
  }

  try {
    const ghRes = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers: {
        'User-Agent': 'CodePulse-App',
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (!ghRes.ok) {
      return c.json({
        success: true,
        data: {
          configured: true,
          username,
          connected: false,
          error: `GitHub user ${username} not found (${ghRes.status})`
        }
      });
    }

    const ghData = (await ghRes.json()) as any;
    return c.json({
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
        bio: ghData.bio
      }
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.post('/github/connect', requireAuth, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json().catch(() => ({}));
  const username = body?.username;

  if (!username || typeof username !== 'string' || !username.trim()) {
    return c.json({ success: false, error: 'Valid GitHub username is required' }, 400);
  }

  const cleanUsername = username.trim().replace(/^@+/, '');
  try {
    const ghRes = await fetch(`https://api.github.com/users/${encodeURIComponent(cleanUsername)}`, {
      headers: {
        'User-Agent': 'CodePulse-App',
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (!ghRes.ok) {
      return c.json({ success: false, error: `GitHub user "${cleanUsername}" not found` }, 404);
    }

    const ghData = (await ghRes.json()) as any;
    const now = new Date().toISOString();
    const accountId = `pa_github_${userId}`;
    const profileUrl = ghData.html_url || `https://github.com/${cleanUsername}`;

    await c.env.DB.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, last_synced_at, created_at, updated_at)
      VALUES (?, ?, 'github', ?, ?, 'connected', ?, ?, ?)
      ON CONFLICT(user_id, platform) DO UPDATE SET
        username = excluded.username,
        profile_url = excluded.profile_url,
        connection_status = 'connected',
        last_synced_at = excluded.last_synced_at,
        updated_at = excluded.updated_at
    `).bind(accountId, userId, cleanUsername, profileUrl, now, now, now).run();

    return c.json({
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
        bio: ghData.bio
      }
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.delete('/github', requireAuth, async (c) => {
  const userId = c.get('userId');
  try {
    await c.env.DB.prepare("DELETE FROM platform_accounts WHERE user_id = ? AND platform = 'github'").bind(userId).run();
    return c.json({ success: true, data: { disconnected: true } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

export default app;
