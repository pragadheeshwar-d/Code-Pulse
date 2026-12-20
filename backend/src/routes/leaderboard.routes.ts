import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, resolveAuth, requireAuth } from '../middleware/auth.middleware.js';
import { LeaderboardCategory, LeaderboardPeriod, LeaderboardService } from '../services/leaderboard.service.js';

const router = Router();
const leaderboardService = new LeaderboardService();

router.use(resolveAuth);
const getViewerId = (req: Request): string | null => (req as AuthenticatedRequest).userId || null;

const querySchema = z.object({
  period: z.enum(['all', 'monthly', 'weekly']).optional().default('all'),
  platform: z.enum(['all', 'leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder']).optional().default('all'),
  country: z.string().max(80).optional().default('all'),
  college: z.string().max(120).optional().default('all'),
  minProblems: z.coerce.number().int().min(0).max(50000).optional().default(0),
  verifiedOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  search: z.string().max(80).optional().default(''),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
});

function handleCategory(category: LeaderboardCategory) {
  return async (req: Request, res: Response) => {
    try {
      const parsed = querySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid query parameters' });
        return;
      }

      const q = parsed.data;
      const data = await leaderboardService.getRankings({
        category,
        viewerUserId: getViewerId(req),
        period: q.period as LeaderboardPeriod,
        platform: q.platform,
        country: q.country,
        college: q.college,
        minProblems: q.minProblems,
        verifiedOnly: q.verifiedOnly,
        search: q.search,
        page: q.page,
        limit: q.limit
      });

      res.json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || 'Failed to load leaderboard' });
    }
  };
}

router.get('/overview', async (req: Request, res: Response) => {
  try {
    const data = await leaderboardService.getOverview(getViewerId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/global', handleCategory('global'));
router.get('/monthly', handleCategory('monthly'));
router.get('/streaks', handleCategory('streaks'));
router.get('/problems', handleCategory('problems'));
router.get('/contests', handleCategory('contests'));
router.get('/improved', handleCategory('improved'));

router.get('/friends', requireAuth, handleCategory('friends'));

router.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getViewerId(req)!;
    const data = await leaderboardService.getMyRanking(userId);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/developer/:username', async (req: Request, res: Response) => {
  try {
    const data = await leaderboardService.getDeveloperDetail(req.params.username, getViewerId(req));
    if (!data) {
      res.status(404).json({ success: false, error: 'Developer profile not found or private' });
      return;
    }
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/history/:username', async (req: Request, res: Response) => {
  try {
    const rangeParam = String(req.query.range || '30d');
    const range = (['7d', '30d', '90d', 'all'].includes(rangeParam) ? rangeParam : '30d') as
      | '7d'
      | '30d'
      | '90d'
      | 'all';
    const data = await leaderboardService.getRankingHistory(req.params.username, range, getViewerId(req));
    if (!data) {
      res.status(404).json({ success: false, error: 'Developer history not found or private' });
      return;
    }
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/follow/:username', requireAuth, async (req: Request, res: Response) => {
  try {
    const data = await leaderboardService.followDeveloper(getViewerId(req)!, req.params.username);
    res.json({ success: true, data });
  } catch (err: any) {
    const status = /not found/i.test(err.message) ? 404 : 400;
    res.status(status).json({ success: false, error: err.message });
  }
});

router.delete('/follow/:username', requireAuth, async (req: Request, res: Response) => {
  try {
    const data = await leaderboardService.unfollowDeveloper(getViewerId(req)!, req.params.username);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

const preferencesSchema = z.object({
  country: z.string().max(80).nullable().optional(),
  college: z.string().max(120).nullable().optional(),
  username: z.string().min(2).max(40).regex(/^[a-zA-Z0-9._-]+$/).nullable().optional(),
  visibility: z.enum(['public', 'private']).optional(),
  show_in_global: z.boolean().optional(),
  show_in_college: z.boolean().optional()
});

router.patch('/preferences', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid preferences' });
      return;
    }
    const data = await leaderboardService.updatePreferences(getViewerId(req)!, parsed.data);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/refresh', requireAuth, async (_req: Request, res: Response) => {
  try {
    const result = await leaderboardService.recalculateAll();
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
