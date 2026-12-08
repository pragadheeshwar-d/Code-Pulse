import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, resolveAuth } from '../middleware/auth';
import { PlatformService } from '../services/platform';
import { SyncService } from '../services/sync';
import { AnalyticsService } from '../services/analytics';
import { GoalService } from '../services/goal';
import { VerificationService } from '../services/verification';
import practiceRoutes from './practice';
import type { AppEnv, PlatformType } from '../types';

const app = new Hono<AppEnv>();

// Default user resolution middleware across api routes
app.use('*', resolveAuth);

const GoalSchema = z.object({
  title: z.string().min(1),
  goal_type: z.enum(['problems_solved', 'active_days', 'contest_rating', 'contest_count', 'platform_solved']),
  target: z.number().positive(),
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

app.get('/profile', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  let user = await db.prepare(
    'SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?'
  ).bind(userId).first<any>();

  if (!user) {
    user = await db.prepare(
      'SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?'
    ).bind(userId).first<any>();
  }

  let settings = await db.prepare(
    'SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at FROM user_settings WHERE user_id = ?'
  ).bind(userId).first<any>();

  if (!settings) {
    const now = new Date().toISOString();
    await db.prepare(
      'INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(`set_${userId}`, userId, '12h', 'dark', 1, now).run();
    settings = await db.prepare('SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at FROM user_settings WHERE user_id = ?').bind(userId).first<any>();
  }

  return c.json({ success: true, data: { user, settings } });
});

app.patch('/profile', requireAuth, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json().catch(() => ({}));
  const db = c.env.DB;
  const now = new Date().toISOString();
  
  if (body.name || body.email) {
    await db.prepare('UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), updated_at = ? WHERE id = ?').bind(body.name || null, body.email || null, now, userId).run();
    try {
      await db.prepare('UPDATE "user" SET name = COALESCE(?, name), email = COALESCE(?, email), updatedAt = ? WHERE id = ?').bind(body.name || null, body.email || null, now, userId).run();
    } catch {}
  }
  
  if (body.settings || body.auto_sync_interval || body.theme || body.notifications_enabled !== undefined) {
    const s = body.settings || body;
    await db.prepare(
      `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?) 
       ON CONFLICT(user_id) DO UPDATE SET 
       auto_sync_interval = COALESCE(excluded.auto_sync_interval, user_settings.auto_sync_interval), 
       theme = COALESCE(excluded.theme, user_settings.theme), 
       notifications_enabled = COALESCE(excluded.notifications_enabled, user_settings.notifications_enabled), 
       updated_at = excluded.updated_at`
    ).bind(crypto.randomUUID(), userId, s.auto_sync_interval || '12h', s.theme || 'dark', s.notifications_enabled !== undefined ? s.notifications_enabled : 1, now).run();
  }
  
  let updatedUser = await db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').bind(userId).first<any>();
  if (!updatedUser) {
    updatedUser = await db.prepare('SELECT id, name, email, created_at, updated_at FROM users WHERE id = ?').bind(userId).first<any>();
  }
  const updatedSettings = await db.prepare('SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at FROM user_settings WHERE user_id = ?').bind(userId).first<any>();

  return c.json({ success: true, data: { user: updatedUser, settings: updatedSettings } });
});

app.get('/platforms', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const data = await platformService.getPlatformAccountsWithStats(userId);
  return c.json({ success: true, data });
});

app.post('/platforms/connect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    const rawInput = body.username || body.url || body.profileUrl || body.profile_url;
    if (!platform || !rawInput) {
      return c.json({ success: false, error: 'Platform and profile link or username are required' }, 400);
    }
    const platformService = new PlatformService(c.env.DB);
    const data = await platformService.connectPlatform(userId, platform as any, String(rawInput));
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ 
      success: false, 
      error: err.message || 'Failed to connect platform account' 
    }, 400);
  }
});

app.delete('/platforms/:platform', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.param('platform') as PlatformType;
    const platformService = new PlatformService(c.env.DB);
    await platformService.disconnectPlatform(userId, platform);
    return c.json({ success: true, data: { message: 'Disconnected successfully' } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to disconnect platform' }, 400);
  }
});

// Helper to construct VerificationService with optional external AtCoder verifier bindings
const createVerificationService = (c: any) => {
  const secret = c.env.BETTER_AUTH_SECRET || c.env.JWT_SECRET || 'codepulse_ownership_verification_default_hmac_secret_2026';
  return new VerificationService(c.env.DB, secret, {
    url: c.env.ATCODER_VERIFIER_URL,
    serviceSecret: c.env.ATCODER_VERIFIER_SERVICE_SECRET,
    signingSecret: c.env.ATCODER_VERIFIER_SIGNING_SECRET
  });
};

// Verification Handlers
const handleStartVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    const username = body.username || body.url || body.profileUrl || body.profile_url;
    if (!platform || !username) {
      return c.json({ success: false, error: 'Platform and profile link or username are required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.startVerification(userId, platform, String(username));
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleConfirmVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.confirmVerification(userId, platform, body.token);
    if (!result.verified) {
      return c.json({ success: false, verified: false, error: result.message }, 400);
    }
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleGetVerificationStatus = async (c: any) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.query('platform');
    if (!platform) {
      return c.json({ success: false, error: 'Platform query parameter is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.getVerificationStatus(userId, platform as any);
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleResendVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.resendChallenge(userId, platform);
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleCancelVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const cancelled = await verificationService.cancelChallenge(userId, platform);
    return c.json({ success: true, data: { cancelled } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

app.post('/profiles/verification/start', requireAuth, handleStartVerification);
app.post('/platforms/verification/start', requireAuth, handleStartVerification);

app.post('/profiles/verification/confirm', requireAuth, handleConfirmVerification);
app.post('/platforms/verification/confirm', requireAuth, handleConfirmVerification);

app.get('/profiles/verification/status', requireAuth, handleGetVerificationStatus);
app.get('/platforms/verification/status', requireAuth, handleGetVerificationStatus);

app.post('/profiles/verification/resend', requireAuth, handleResendVerification);
app.post('/platforms/verification/resend', requireAuth, handleResendVerification);

app.post('/profiles/verification/cancel', requireAuth, handleCancelVerification);
app.post('/platforms/verification/cancel', requireAuth, handleCancelVerification);

// AtCoder-specific route aliases
app.post('/platforms/atcoder/connect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const rawInput = body.username || body.url || body.profileUrl || body.profile_url;
    if (!rawInput) {
      return c.json({ success: false, error: 'AtCoder profile link or username is required' }, 400);
    }
    const platformService = new PlatformService(c.env.DB);
    const data = await platformService.connectPlatform(userId, 'atcoder', String(rawInput));
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to connect AtCoder account' }, 400);
  }
});

app.post('/platforms/atcoder/verification/start', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const username = body.username || body.url || body.profileUrl || body.profile_url;
    if (!username) {
      return c.json({ success: false, error: 'AtCoder profile link or username is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.startVerification(userId, 'atcoder', String(username));
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.post('/platforms/atcoder/verification/check', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const verificationService = createVerificationService(c);
    const result = await verificationService.confirmVerification(userId, 'atcoder', body.token);
    if (!result.verified) {
      return c.json({ success: false, verified: false, error: result.message }, 400);
    }
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.get('/platforms/atcoder/verification/status', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const verificationService = createVerificationService(c);
    const result = await verificationService.getVerificationStatus(userId, 'atcoder');
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.delete('/platforms/atcoder/disconnect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platformService = new PlatformService(c.env.DB);
    await platformService.disconnectPlatform(userId, 'atcoder');
    return c.json({ success: true, data: { message: 'Disconnected atcoder successfully' } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to disconnect AtCoder' }, 400);
  }
});

app.post('/sync', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const syncService = new SyncService(c.env.DB);
    const data = await syncService.syncAll(userId);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to sync' }, 400);
  }
});

app.post('/sync/:platform', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.param('platform') as PlatformType;
    const syncService = new SyncService(c.env.DB);
    const data = await syncService.syncPlatform(userId, platform);
    if (!data.success) {
      return c.json({ success: false, error: data.error || 'Failed to sync platform' }, 400);
    }
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to sync platform' }, 400);
  }
});

app.get('/stats', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getDashboardOverview(userId);
  return c.json({ success: true, data });
});

app.get('/stats/history', async (c) => {
  const userId = c.get('userId');
  const period = c.req.query('period') || '30d';
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getProblemsSolvedHistory(userId, period);
  return c.json({ success: true, data });
});

app.get('/problems', async (c) => {
  const userId = c.get('userId');
  const limit = parseInt(c.req.query('limit') || '50', 10);
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getRecentActivity(userId, limit);
  return c.json({ success: true, data });
});

app.get('/problems/atcoder-categories', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getAtCoderIndexCounts(userId);
  return c.json({ success: true, data });
});

app.get('/activity', async (c) => {
  const userId = c.get('userId');
  const platform = c.req.query('platform');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getCodingActivity(userId, platform);
  return c.json({ success: true, data });
});

app.get('/goals', async (c) => {
  const userId = c.get('userId');
  const goalService = new GoalService(c.env.DB);
  const data = await goalService.getGoals(userId);
  return c.json({ success: true, data });
});

app.post('/goals', requireAuth, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json().catch(() => ({}));
  const parsed = GoalSchema.safeParse(body);
  
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid input', details: parsed.error.format() }, 400);
  }
  
  const goalService = new GoalService(c.env.DB);
  const data = await goalService.createGoal(userId, parsed.data as any);
  return c.json({ success: true, data }, 201);
});

app.delete('/goals/:id', requireAuth, async (c) => {
  const userId = c.get('userId');
  const id = c.req.param('id');
  const goalService = new GoalService(c.env.DB);
  await goalService.deleteGoal(userId, id);
  return c.json({ success: true, data: { message: 'Goal deleted' } });
});

app.get('/contests', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getContests(userId);
  return c.json({ success: true, data });
});

app.get('/analytics', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  
  const [difficulty, topics, insights] = await Promise.all([
    analyticsService.getDifficultyDistribution(userId),
    analyticsService.getTopicDistribution(userId),
    analyticsService.getSmartInsights(userId)
  ]);
  
  return c.json({ 
    success: true, 
    data: { difficulty, topics, insights } 
  });
});

app.get('/sync-logs', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const { results } = await db.prepare(
    'SELECT id, user_id, platform, status, started_at, completed_at, error_message FROM sync_logs WHERE user_id = ? ORDER BY started_at DESC LIMIT 50'
  ).bind(userId).all();
  return c.json({ success: true, data: results });
});

app.route('/practice', practiceRoutes);

export default app;
