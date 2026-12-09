import { Hono } from 'hono';
import { requireAuth, resolveAuth } from '../middleware/auth';
import { WorkerLeaderboardService } from '../services/leaderboard';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();
app.use('*', resolveAuth);

function handleCategory(category: string) {
  return async (c: any) => {
    try {
      const svc = new WorkerLeaderboardService(c.env.DB);
      const q = c.req.query();
      const data = await svc.getRankings({
        category,
        viewerUserId: c.get('userId') || null,
        period: q.period || 'all',
        platform: q.platform || 'all',
        country: q.country || 'all',
        college: q.college || 'all',
        minProblems: Number(q.minProblems || 0),
        verifiedOnly: q.verifiedOnly !== 'false',
        search: q.search || '',
        page: Number(q.page || 1),
        limit: Number(q.limit || 20)
      });
      return c.json({ success: true, data });
    } catch (err: any) {
      return c.json({ success: false, error: err.message }, 500);
    }
  };
}

app.get('/overview', async (c) => {
  const svc = new WorkerLeaderboardService(c.env.DB);
  const data = await svc.getOverview(c.get('userId') || null);
  return c.json({ success: true, data });
});

app.get('/global', handleCategory('global'));
app.get('/monthly', handleCategory('monthly'));
app.get('/streaks', handleCategory('streaks'));
app.get('/problems', handleCategory('problems'));
app.get('/contests', handleCategory('contests'));
app.get('/improved', handleCategory('improved'));
app.get('/friends', requireAuth, handleCategory('friends'));

app.get('/me', requireAuth, async (c) => {
  const svc = new WorkerLeaderboardService(c.env.DB);
  const data = await svc.getMyRanking(c.get('userId'));
  return c.json({ success: true, data });
});

app.post('/refresh', requireAuth, async (c) => {
  const svc = new WorkerLeaderboardService(c.env.DB);
  const data = await svc.recalculateAll();
  return c.json({ success: true, data });
});

export default app;
