import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { PracticeService } from '../services/practice';
import { CatalogSyncService } from '../services/catalogSync';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const ProgressSchema = z.object({
  problem_id: z.string().min(1),
  status: z.enum(['unsolved', 'attempted', 'solved', 'revision']),
  notes: z.string().max(1000).optional()
});

app.get('/summary', async (c) => {
  try {
    const userId = c.get('userId');
    const service = new PracticeService(c.env.DB);
    const data = await service.getDashboardSummary(userId);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load Practice Hub summary' }, 500);
  }
});

app.get('/recommendations', async (c) => {
  try {
    const userId = c.get('userId');
    const service = new PracticeService(c.env.DB);
    const data = await service.getRecommendations(userId);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to generate recommendations' }, 500);
  }
});

app.get('/patterns', async (c) => {
  try {
    const userId = c.get('userId');
    const service = new PracticeService(c.env.DB);
    const data = await service.getPatterns(userId);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load DSA patterns' }, 500);
  }
});

app.get('/patterns/:slug/problems', async (c) => {
  try {
    const userId = c.get('userId');
    const slug = c.req.param('slug');
    const service = new PracticeService(c.env.DB);
    const data = await service.getPatternProblems(userId, slug, {
      platform: c.req.query('platform'),
      difficulty: c.req.query('difficulty'),
      status: c.req.query('status'),
      search: c.req.query('search'),
      sort: (c.req.query('sort') as 'title' | 'difficulty' | 'platform' | undefined) || 'difficulty',
      page: parseInt(c.req.query('page') || '1', 10) || 1,
      limit: parseInt(c.req.query('limit') || '20', 10) || 20
    });
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load pattern problems' }, 500);
  }
});

app.get('/collections', async (c) => {
  try {
    const userId = c.get('userId');
    const type = c.req.query('type') === 'interview' ? 'interview' : 'problem_set';
    const service = new PracticeService(c.env.DB);
    const data = await service.getCollections(userId, type);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load collections' }, 500);
  }
});

app.get('/collections/:slug/problems', async (c) => {
  try {
    const userId = c.get('userId');
    const slug = c.req.param('slug');
    const service = new PracticeService(c.env.DB);
    const data = await service.getCollectionProblems(userId, slug, {
      platform: c.req.query('platform'),
      difficulty: c.req.query('difficulty'),
      topic: c.req.query('topic'),
      pattern: c.req.query('pattern'),
      status: c.req.query('status'),
      classification: c.req.query('classification'),
      search: c.req.query('search'),
      sort: (c.req.query('sort') as any) || 'classification',
      page: parseInt(c.req.query('page') || '1', 10) || 1,
      limit: parseInt(c.req.query('limit') || '20', 10) || 20
    });
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load collection problems' }, 500);
  }
});

app.get('/problems', async (c) => {
  try {
    const userId = c.get('userId');
    const service = new PracticeService(c.env.DB);
    const data = await service.getProblems(userId, {
      platform: c.req.query('platform'),
      difficulty: c.req.query('difficulty'),
      topic: c.req.query('topic'),
      pattern: c.req.query('pattern'),
      company: c.req.query('company'),
      status: c.req.query('status'),
      collection: c.req.query('collection'),
      search: c.req.query('search'),
      page: parseInt(c.req.query('page') || '1', 10) || 1,
      limit: parseInt(c.req.query('limit') || '25', 10) || 25
    });
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load practice problems' }, 500);
  }
});

app.post('/progress', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const parsed = ProgressSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Invalid progress payload', details: parsed.error.format() }, 400);
    }
    const service = new PracticeService(c.env.DB);
    const data = await service.updateProblemProgress(
      userId,
      parsed.data.problem_id,
      parsed.data.status,
      parsed.data.notes
    );
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to update progress' }, 400);
  }
});

const SyncCatalogSchema = z.object({
  platform: z.enum(['all', 'leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).default('all')
});

app.get('/catalog/coverage', async (c) => {
  try {
    const practiceService = new PracticeService(c.env.DB);
    await practiceService.ensureCatalogSeeded();
    const syncService = new CatalogSyncService(c.env.DB);
    const data = await syncService.getCoverageReport();
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to load catalog coverage' }, 500);
  }
});

app.post('/catalog/sync', requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const parsed = SyncCatalogSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Invalid sync payload', details: parsed.error.format() }, 400);
    }
    const practiceService = new PracticeService(c.env.DB);
    await practiceService.ensureCatalogSeeded();
    const syncService = new CatalogSyncService(c.env.DB);
    const result = await syncService.syncPlatform(parsed.data.platform);
    const coverage = await syncService.getCoverageReport();
    return c.json({ success: true, data: { result, coverage } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Catalog synchronization failed' }, 500);
  }
});

export default app;
