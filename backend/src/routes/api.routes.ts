import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PlatformService } from '../services/platform.service.js';
import { SyncService } from '../services/sync.service.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { GoalService } from '../services/goal.service.js';
import { VerificationService } from '../verification/verification.service.js';
import { getDb } from '../db/database.js';
import { PlatformType } from '../types/index.js';

import { AuthenticatedRequest, resolveAuth, requireAuth, DEFAULT_USER_ID } from '../middleware/auth.middleware.js';

const router = Router();
const platformService = new PlatformService();
const syncService = new SyncService();
const analyticsService = new AnalyticsService();
const goalService = new GoalService();
const verificationService = new VerificationService();

// Resolve active user (Bearer JWT if present, or user_default)
router.use(resolveAuth);
const getUserId = (req: Request): string => (req as AuthenticatedRequest).userId || DEFAULT_USER_ID;

/**
 * GET /api/profile
 */
router.get('/profile', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  let user = db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').get(userId) as any;
  if (!user) {
    user = db.prepare('SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId);
  }
  let settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  if (!settings) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      VALUES (?, ?, '12h', 'dark', 1, ?)
    `).run(`set_${userId}`, userId, now);
    settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  }
  res.json({ success: true, data: { user, settings } });
});

/**
 * PATCH /api/profile
 */
router.patch('/profile', requireAuth, (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { name, headline, email, auto_sync_interval, theme } = req.body;
  const db = getDb();
  const now = new Date().toISOString();

  if (name || headline || email) {
    db.prepare(`
      UPDATE users
      SET name = COALESCE(?, name),
          headline = COALESCE(?, headline),
          email = COALESCE(?, email),
          updated_at = ?
      WHERE id = ?
    `).run(name || null, headline || null, email || null, now, userId);

    try {
      db.prepare(`
        UPDATE "user"
        SET name = COALESCE(?, name),
            email = COALESCE(?, email),
            updatedAt = ?
        WHERE id = ?
      `).run(name || null, email || null, now, userId);
    } catch {}
  }

  if (auto_sync_interval || theme) {
    db.prepare(`
      UPDATE user_settings
      SET auto_sync_interval = COALESCE(?, auto_sync_interval),
          theme = COALESCE(?, theme),
          updated_at = ?
      WHERE user_id = ?
    `).run(auto_sync_interval || null, theme || null, now, userId);
  }

  let updatedUser = db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').get(userId) as any;
  if (!updatedUser) {
    updatedUser = db.prepare('SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId);
  }
  const updatedSettings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);

  res.json({ success: true, data: { user: updatedUser, settings: updatedSettings } });
});

/**
 * GET /api/platforms
 */
router.get('/platforms', async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    res.json({ success: true, data: platforms });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/platforms/connect
 */
const ConnectSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  username: z.string().min(1, 'Profile link or username is required').max(500)
});

router.post('/platforms/connect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const body = {
      platform: req.body.platform,
      username: req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url
    };
    const validated = ConnectSchema.parse(body);
    const result = await platformService.connectPlatform(userId, validated.platform, validated.username);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * Verification Schemas
 */
const VerificationStartSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  username: z.string().min(1, 'Profile link or username is required').max(500)
});

const VerificationConfirmSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  token: z.string().optional()
});

const VerificationPlatformQuerySchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder'])
});

const handleStartVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const body = {
      platform: req.body.platform,
      username: req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url
    };
    const validated = VerificationStartSchema.parse(body);
    const result = await verificationService.startVerification(userId, validated.platform, validated.username);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleConfirmVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const result = await verificationService.confirmVerification(userId, validated.platform, validated.token);
    if (!result.verified) {
      res.status(400).json({ success: false, error: result.message, data: result });
      return;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleGetVerificationStatus = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationPlatformQuerySchema.parse({ platform: req.query.platform });
    const status = await verificationService.getVerificationStatus(userId, validated.platform);
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleResendVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const result = await verificationService.resendChallenge(userId, validated.platform);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleCancelVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const cancelled = await verificationService.cancelChallenge(userId, validated.platform);
    res.json({ success: true, data: { cancelled } });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

/**
 * POST /api/profiles/verification/start and /api/platforms/verification/start
 */
router.post('/profiles/verification/start', requireAuth, handleStartVerification);
router.post('/platforms/verification/start', requireAuth, handleStartVerification);

/**
 * POST /api/profiles/verification/confirm and /api/platforms/verification/confirm
 */
router.post('/profiles/verification/confirm', requireAuth, handleConfirmVerification);
router.post('/platforms/verification/confirm', requireAuth, handleConfirmVerification);

/**
 * GET /api/profiles/verification/status and /api/platforms/verification/status
 */
router.get('/profiles/verification/status', requireAuth, handleGetVerificationStatus);
router.get('/platforms/verification/status', requireAuth, handleGetVerificationStatus);

/**
 * POST /api/profiles/verification/resend and /api/platforms/verification/resend
 */
router.post('/profiles/verification/resend', requireAuth, handleResendVerification);
router.post('/platforms/verification/resend', requireAuth, handleResendVerification);

/**
 * POST /api/profiles/verification/cancel and /api/platforms/verification/cancel
 */
router.post('/profiles/verification/cancel', requireAuth, handleCancelVerification);
router.post('/platforms/verification/cancel', requireAuth, handleCancelVerification);

/**
 * AtCoder-specific route aliases (parity with Worker API)
 */
router.post('/platforms/atcoder/connect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const rawInput = req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url;
    if (!rawInput) {
      res.status(400).json({ success: false, error: 'AtCoder profile link or username is required' });
      return;
    }
    const validated = ConnectSchema.parse({ platform: 'atcoder', username: String(rawInput) });
    const data = await platformService.connectPlatform(userId, 'atcoder', validated.username);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Failed to connect AtCoder account' });
  }
});

router.post('/platforms/atcoder/verification/start', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const username = req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url;
    if (!username) {
      res.status(400).json({ success: false, error: 'AtCoder profile link or username is required' });
      return;
    }
    const validated = VerificationStartSchema.parse({ platform: 'atcoder', username: String(username) });
    const result = await verificationService.startVerification(userId, 'atcoder', validated.username);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/platforms/atcoder/verification/check', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const result = await verificationService.confirmVerification(userId, 'atcoder', req.body?.token);
    if (!result.verified) {
      res.status(400).json({ success: false, verified: false, error: result.message, data: result });
      return;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/platforms/atcoder/verification/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const result = await verificationService.getVerificationStatus(userId, 'atcoder');
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/platforms/atcoder/disconnect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const removed = await platformService.disconnectPlatform(userId, 'atcoder');
    res.json({ success: true, data: { removed, message: 'Disconnected atcoder successfully' } });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Failed to disconnect AtCoder' });
  }
});

/**
 * DELETE /api/platforms/:platform
 */
router.delete('/platforms/:platform', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const platform = req.params.platform as PlatformType;
    const removed = await platformService.disconnectPlatform(userId, platform);
    res.json({ success: true, data: { removed } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/sync
 */
router.post('/sync', requireAuth, async (req: Request, res: Response) => {
  try {
    const results = await syncService.syncAll(getUserId(req));
    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/sync/:platform
 */
router.post('/sync/:platform', requireAuth, async (req: Request, res: Response) => {
  try {
    const platform = req.params.platform as PlatformType;
    const result = await syncService.syncPlatform(getUserId(req), platform);
    if (!result.success) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/stats
 */
router.get('/stats', (req: Request, res: Response) => {
  try {
    const overview = analyticsService.getDashboardOverview(getUserId(req));
    res.json({ success: true, data: overview });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/stats/history
 */
router.get('/stats/history', (req: Request, res: Response) => {
  try {
    const period = (req.query.period as string) || '30d';
    const history = analyticsService.getProblemsSolvedHistory(getUserId(req), period);
    res.json({ success: true, data: history });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/problems
 */
router.get('/problems', (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string, 10) || 50;
    const problems = analyticsService.getRecentActivity(getUserId(req), limit);
    res.json({ success: true, data: problems });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/problems/atcoder-categories
 */
router.get('/problems/atcoder-categories', (req: Request, res: Response) => {
  try {
    const data = analyticsService.getAtCoderIndexCounts(getUserId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/activity
 */
router.get('/activity', (req: Request, res: Response) => {
  try {
    const platform = req.query.platform as string | undefined;
    const activity = analyticsService.getCodingActivity(getUserId(req), platform);
    res.json({ success: true, data: activity });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/goals
 */
router.get('/goals', (req: Request, res: Response) => {
  try {
    const goals = goalService.getGoals(getUserId(req));
    res.json({ success: true, data: goals });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/goals
 */
const GoalSchema = z.object({
  title: z.string().min(1, 'Goal title is required'),
  goal_type: z.enum(['problems_solved', 'active_days', 'contest_rating', 'contest_count', 'platform_solved']),
  target: z.number().positive('Target must be positive'),
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD')
});

router.post('/goals', requireAuth, (req: Request, res: Response) => {
  try {
    const validated = GoalSchema.parse(req.body);
    const created = goalService.createGoal(getUserId(req), validated);
    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/goals/:id
 */
router.delete('/goals/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const deleted = goalService.deleteGoal(getUserId(req), req.params.id);
    res.json({ success: true, data: { deleted } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/contests
 */
router.get('/contests', (req: Request, res: Response) => {
  try {
    const contests = analyticsService.getContests(getUserId(req));
    res.json({ success: true, data: contests });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/analytics
 */
router.get('/analytics', (req: Request, res: Response) => {
  try {
    const difficulty = analyticsService.getDifficultyDistribution(getUserId(req));
    const topics = analyticsService.getTopicDistribution(getUserId(req));
    const insights = analyticsService.getSmartInsights(getUserId(req));

    res.json({
      success: true,
      data: {
        difficulty,
        topics,
        insights
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/sync-logs
 */
router.get('/sync-logs', (req: Request, res: Response) => {
  try {
    const db = getDb();
    const logs = db.prepare(`
      SELECT * FROM sync_logs WHERE user_id = ? ORDER BY started_at DESC LIMIT 50
    `).all(getUserId(req));
    res.json({ success: true, data: logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
