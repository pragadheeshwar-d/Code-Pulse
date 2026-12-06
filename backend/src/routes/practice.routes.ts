import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PracticeService } from '../services/practice.service.js';
import { CatalogSyncService } from '../services/catalogSync.service.js';
import { AuthenticatedRequest, requireAuth, DEFAULT_USER_ID } from '../middleware/auth.middleware.js';

const router = Router();
const practiceService = new PracticeService();
const catalogSyncService = new CatalogSyncService();
const getUserId = (req: Request): string => (req as AuthenticatedRequest).userId || DEFAULT_USER_ID;

const ProgressSchema = z.object({
  problem_id: z.string().min(1),
  status: z.enum(['unsolved', 'attempted', 'solved', 'revision']),
  notes: z.string().max(1000).optional()
});

router.get('/summary', (req: Request, res: Response) => {
  try {
    const data = practiceService.getDashboardSummary(getUserId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load Practice Hub summary' });
  }
});

router.get('/recommendations', (req: Request, res: Response) => {
  try {
    const data = practiceService.getRecommendations(getUserId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to generate recommendations' });
  }
});

router.get('/patterns', (req: Request, res: Response) => {
  try {
    const data = practiceService.getPatterns(getUserId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load DSA patterns' });
  }
});

router.get('/patterns/:slug/problems', (req: Request, res: Response) => {
  try {
    const data = practiceService.getPatternProblems(getUserId(req), req.params.slug, {
      platform: req.query.platform as string | undefined,
      difficulty: req.query.difficulty as string | undefined,
      status: req.query.status as string | undefined,
      search: req.query.search as string | undefined,
      sort: (req.query.sort as 'title' | 'difficulty' | 'platform' | undefined) || 'difficulty',
      page: parseInt(String(req.query.page || '1'), 10) || 1,
      limit: parseInt(String(req.query.limit || '20'), 10) || 20
    });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load pattern problems' });
  }
});

router.get('/collections', (req: Request, res: Response) => {
  try {
    const type = req.query.type === 'interview' ? 'interview' : 'problem_set';
    const data = practiceService.getCollections(getUserId(req), type);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load collections' });
  }
});

router.get('/collections/:slug/problems', (req: Request, res: Response) => {
  try {
    const data = practiceService.getCollectionProblems(getUserId(req), req.params.slug, {
      platform: req.query.platform as string | undefined,
      difficulty: req.query.difficulty as string | undefined,
      topic: req.query.topic as string | undefined,
      pattern: req.query.pattern as string | undefined,
      status: req.query.status as string | undefined,
      classification: req.query.classification as string | undefined,
      search: req.query.search as string | undefined,
      sort: (req.query.sort as any) || 'classification',
      page: parseInt(String(req.query.page || '1'), 10) || 1,
      limit: parseInt(String(req.query.limit || '20'), 10) || 20
    });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load collection problems' });
  }
});

router.get('/problems', (req: Request, res: Response) => {
  try {
    const data = practiceService.getProblems(getUserId(req), {
      platform: req.query.platform as string | undefined,
      difficulty: req.query.difficulty as string | undefined,
      topic: req.query.topic as string | undefined,
      pattern: req.query.pattern as string | undefined,
      company: req.query.company as string | undefined,
      status: req.query.status as string | undefined,
      collection: req.query.collection as string | undefined,
      search: req.query.search as string | undefined,
      page: parseInt(String(req.query.page || '1'), 10) || 1,
      limit: parseInt(String(req.query.limit || '25'), 10) || 25
    });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load practice problems' });
  }
});

router.post('/progress', requireAuth, (req: Request, res: Response) => {
  try {
    const parsed = ProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid progress payload', details: parsed.error.format() });
      return;
    }
    const data = practiceService.updateProblemProgress(
      getUserId(req),
      parsed.data.problem_id,
      parsed.data.status,
      parsed.data.notes
    );
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Failed to update progress' });
  }
});

const SyncCatalogSchema = z.object({
  platform: z.enum(['all', 'leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).default('all'),
  mode: z.enum(['full', 'incremental']).default('full')
});

router.get('/catalog/coverage', (_req: Request, res: Response) => {
  try {
    practiceService.ensureCatalogSeeded();
    const data = catalogSyncService.getCoverageReport();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load catalog coverage' });
  }
});

router.post('/catalog/sync', requireAuth, async (req: Request, res: Response) => {
  try {
    practiceService.ensureCatalogSeeded();
    const parsed = SyncCatalogSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid sync request', details: parsed.error.format() });
      return;
    }
    const result = await catalogSyncService.syncPlatform(parsed.data.platform, parsed.data.mode);
    const coverage = catalogSyncService.getCoverageReport();
    res.json({ success: true, data: { result, coverage } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Catalog synchronization failed' });
  }
});

export default router;
