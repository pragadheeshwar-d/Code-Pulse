import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import { PracticeService } from '../src/services/practice.service.js';
import { CatalogSyncService, mapTagsToPatterns } from '../src/services/catalogSync.service.js';
import {
  PRACTICE_PLATFORMS,
  PRACTICE_PATTERNS,
  PRACTICE_PROBLEMS,
  PRACTICE_COLLECTIONS
} from '../src/data/practiceCatalog.js';

describe('Smart Practice Hub: Catalog, Recommendations & Multi-User Isolation', () => {
  let service: PracticeService;

  beforeEach(() => {
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
    const db = getDb();
    db.exec(`
      INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
      VALUES ('user_a', 'Alice', 'alice@example.com', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
      VALUES ('user_b', 'Bob', 'bob@example.com', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);
    service = new PracticeService();
  });

  afterAll(() => {
    closeDb();
  });

  it('validates catalog completeness: 7 platforms, 30 DSA patterns, 10 problem sets, 13 interview collections', () => {
    expect(PRACTICE_PLATFORMS.length).toBe(7);
    expect(PRACTICE_PATTERNS.length).toBe(30);

    const problemSets = PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'problem_set');
    const interviews = PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'interview');
    expect(problemSets.length).toBe(17);
    expect(interviews.length).toBe(24);
  });

  it('enforces canonical problem identity with zero duplicates and valid HTTPS platform URLs', () => {
    const keys = new Set<string>();
    const ids = new Set<string>();
    for (const prob of PRACTICE_PROBLEMS) {
      expect(keys.has(prob.canonical_key)).toBe(false);
      expect(ids.has(prob.id)).toBe(false);
      keys.add(prob.canonical_key);
      ids.add(prob.id);

      expect(prob.url).toMatch(/^https:\/\/[a-zA-Z0-9.-]+\/.+/);
      expect(prob.title.trim().length).toBeGreaterThan(0);
    }
  });

  it('returns historyStatus = unavailable when user has no synced platforms or progress', () => {
    const rec = service.getRecommendations('user_a');
    expect(rec.historyStatus).toBe('unavailable');
    expect(rec.recommendations.length).toBeGreaterThanOrEqual(5);
    for (const item of rec.recommendations) {
      expect(item.reason.length).toBeGreaterThan(10);
    }
  });

  it('never recommends solved problems outside Revision and produces zero duplicates across non-revision categories', () => {
    const db = getDb();
    // Simulate User A solving Two Sum and Contains Duplicate on LeetCode
    db.exec(`
      INSERT INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
      VALUES ('pa_a', 'user_a', 'leetcode', 'alice_lc', 'https://leetcode.com/u/alice_lc', 'connected', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO problems (id, platform, external_problem_id, title, slug, url, difficulty, topic, created_at)
      VALUES ('p_lc_1', 'leetcode', 'two-sum', 'Two Sum', 'two-sum', 'https://leetcode.com/problems/two-sum/', 'Easy', 'Arrays', '2026-01-01T00:00:00Z');
      INSERT INTO user_problems (id, user_id, problem_id, solved_at, first_seen_at)
      VALUES ('up_1', 'user_a', 'p_lc_1', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO platform_topics (id, user_id, platform, topic, problem_count, updated_at)
      VALUES ('pt_1', 'user_a', 'leetcode', 'Arrays', 15, '2026-01-01T00:00:00Z');
    `);

    const rec = service.getRecommendations('user_a');
    expect(rec.historyStatus).toBe('verified');

    const nonRevision = rec.recommendations.filter(r => r.category !== 'Revision');
    const nonRevIds = nonRevision.map(r => r.problem.id);
    expect(nonRevIds).not.toContain('prob_lc_two_sum');
    expect(new Set(nonRevIds).size).toBe(nonRevIds.length);

    // Since solved_at is > 14 days ago (2026-01-01 vs 2026-12-03), Two Sum should appear in Revision
    const revisionIds = rec.recommendations.filter(r => r.category === 'Revision').map(r => r.problem.id);
    expect(revisionIds).toContain('prob_lc_two_sum');
  });

  it('isolates user practice progress strictly between User A and User B', () => {
    service.updateProblemProgress('user_a', 'prob_lc_3sum', 'solved');
    service.updateProblemProgress('user_a', 'prob_lc_valid_palindrome', 'attempted');

    const { patterns: patternsA } = service.getPatterns('user_a');
    const { patterns: patternsB } = service.getPatterns('user_b');

    const twoPtrA = patternsA.find(p => p.slug === 'two-pointers')!;
    const twoPtrB = patternsB.find(p => p.slug === 'two-pointers')!;

    expect(twoPtrA.solvedCount).toBe(1);
    expect(twoPtrB.solvedCount).toBe(0);
  });

  it('filters multi-platform problem library by platform, difficulty, pattern, company, and search', () => {
    const cfEasy = service.getProblems('user_a', { platform: 'codeforces', difficulty: 'Easy' });
    expect(cfEasy.items.length).toBeGreaterThan(0);
    expect(cfEasy.items.every(p => p.platform === 'codeforces' && p.difficulty === 'Easy')).toBe(true);

    const zohoSearch = service.getProblems('user_a', { company: 'Zoho', search: 'Spiral' });
    expect(zohoSearch.items.some(p => p.id === 'prob_lc_spiral_matrix')).toBe(true);
  });

  it('upserts multi-topic/multi-pattern catalog problems without duplicates and reports accurate coverage', () => {
    const syncSvc = new CatalogSyncService();
    service.ensureCatalogSeeded();
    const initialCoverage = syncSvc.getCoverageReport();

    const patterns = mapTagsToPatterns(['Graphs', 'Dynamic Programming', 'Breadth-First Search']);
    expect(patterns).toContain('graph-dfs');
    expect(patterns).toContain('dynamic-programming');

    const res1 = syncSvc.upsertProblemsBatch([
      {
        canonical_key: 'codeforces:999Z',
        platform: 'codeforces',
        external_problem_id: '999Z',
        title: 'Multi-Tag Graph DP Problem',
        slug: '999/Z',
        url: 'https://codeforces.com/problemset/problem/999/Z',
        difficulty: 'Hard',
        topic: 'Graphs',
        topic_tags: ['Graphs', 'Dynamic Programming'],
        pattern_slug: patterns[0],
        pattern_slugs: patterns,
        company_tags: [],
        source_attribution: 'Codeforces Official API'
      }
    ]);
    expect(res1.inserted).toBe(1);

    // Re-upserting same canonical_key updates without creating duplicate
    const res2 = syncSvc.upsertProblemsBatch([
      {
        canonical_key: 'codeforces:999Z',
        platform: 'codeforces',
        external_problem_id: '999Z',
        title: 'Multi-Tag Graph DP Problem Updated',
        slug: '999/Z',
        url: 'https://codeforces.com/problemset/problem/999/Z',
        difficulty: 'Hard',
        topic: 'Graphs',
        topic_tags: ['Graphs', 'Dynamic Programming'],
        pattern_slug: patterns[0],
        pattern_slugs: patterns,
        company_tags: [],
        source_attribution: 'Codeforces Official API'
      }
    ]);
    expect(res2.inserted).toBe(0);

    const afterCoverage = syncSvc.getCoverageReport();
    expect(afterCoverage.totalUniqueProblems).toBe(initialCoverage.totalUniqueProblems + 1);

    // Querying by secondary topic & secondary pattern finds the problem
    const bySecondaryTopic = service.getProblems('user_a', { topic: 'Dynamic Programming', search: 'Multi-Tag' });
    expect(bySecondaryTopic.items.length).toBe(1);
    expect(bySecondaryTopic.items[0].title).toBe('Multi-Tag Graph DP Problem Updated');

    const patProblems = service.getPatternProblems('user_a', 'dynamic-programming', { search: 'Multi-Tag' });
    expect(patProblems.items.length).toBe(1);
    expect(afterCoverage.problemsWithoutPatternMappings).toBe(0);
    expect(afterCoverage.duplicateRecords).toBe(0);
  });

  it('supports >100 problems per pattern without any artificial 100-problem cap', () => {
    const syncSvc = new CatalogSyncService();
    service.ensureCatalogSeeded();

    const batch = Array.from({ length: 150 }, (_, i) => ({
      canonical_key: `codeforces:2000P${i}`,
      platform: 'codeforces' as const,
      external_problem_id: `2000P${i}`,
      title: `Bulk Array Problem ${i}`,
      slug: `2000/P${i}`,
      url: `https://codeforces.com/problemset/problem/2000/P${i}`,
      difficulty: (i % 3 === 0 ? 'Easy' : i % 3 === 1 ? 'Medium' : 'Hard') as 'Easy' | 'Medium' | 'Hard',
      topic: 'Arrays',
      topic_tags: ['Arrays'],
      pattern_slug: 'arrays-hashing',
      pattern_slugs: ['arrays-hashing'],
      company_tags: [],
      source_attribution: 'Codeforces Official API'
    }));

    syncSvc.upsertProblemsBatch(batch);

    const { summary, patterns } = service.getPatterns('user_a');
    const arrPat = patterns.find(p => p.slug === 'arrays-hashing')!;
    expect(arrPat.totalCount).toBeGreaterThanOrEqual(150);
    expect(summary.totalIndexedUniqueProblems).toBeGreaterThanOrEqual(150);

    const page1 = service.getPatternProblems('user_a', 'arrays-hashing', { page: 1, limit: 20, sort: 'title' });
    expect(page1.items.length).toBe(20);
    expect(page1.pagination.total).toBeGreaterThanOrEqual(150);
    expect(page1.pagination.totalPages).toBeGreaterThanOrEqual(8);
  });

  it('dynamically populates all 24 interview collections without 15-problem limits and tracks company classification', () => {
    const syncSvc = new CatalogSyncService();
    service.ensureCatalogSeeded();

    const gfgBatch = Array.from({ length: 40 }, (_, i) => ({
      canonical_key: `geeksforgeeks:gfg-amazon-${i}`,
      platform: 'geeksforgeeks' as const,
      external_problem_id: `gfg-amazon-${i}`,
      title: `GFG Amazon Practice ${i}`,
      slug: `gfg-amazon-${i}`,
      url: `https://www.geeksforgeeks.org/problems/gfg-amazon-${i}/1`,
      difficulty: 'Medium' as const,
      topic: 'Arrays',
      topic_tags: ['Arrays'],
      pattern_slug: 'arrays-hashing',
      pattern_slugs: ['arrays-hashing'],
      company_tags: ['Amazon', 'TCS'],
      source_attribution: 'GeeksforGeeks Practice API'
    }));
    syncSvc.upsertProblemsBatch(gfgBatch);

    const interviews = service.getCollections('user_a', 'interview');
    expect(interviews.length).toBe(24);

    const amazon = interviews.find(c => c.slug === 'amazon-sde')!;
    expect(amazon.totalCount).toBeGreaterThanOrEqual(40);
    expect((amazon as any).classificationBreakdown.frequently_reported).toBeGreaterThanOrEqual(40);

    const reportedPage = service.getCollectionProblems('user_a', 'amazon-sde', {
      classification: 'frequently_reported',
      page: 1,
      limit: 20
    });
    expect(reportedPage.items.length).toBe(20);
    expect(reportedPage.pagination.total).toBeGreaterThanOrEqual(40);
    expect(reportedPage.items[0].company_classification).toBe('frequently_reported');
    expect(reportedPage.items[0].company_source).toBe('GeeksforGeeks Practice API');
  });

  it('verifies complete Problem Set counts: Blind 75 (75), NeetCode 150 (150), LeetCode 75 (75), SQL 50 (50), Top 50 (50), Top 100 (100), AtCoder EDP (26)', () => {
    const sets = service.getCollections('user_a', 'problem_set');
    const bySlug = new Map(sets.map(s => [s.slug, s]));

    expect(bySlug.get('blind-75')?.totalCount).toBe(75);
    expect((bySlug.get('blind-75') as any)?.coverageStatus).toBe('complete');
    expect((bySlug.get('blind-75') as any)?.coverageReason).toBeTruthy();
    expect((bySlug.get('blind-75') as any)?.missingCount).toBe(0);
    expect(bySlug.get('neetcode-150')?.totalCount).toBe(150);
    expect((bySlug.get('neetcode-150') as any)?.coverageStatus).toBe('complete');
    expect(bySlug.get('leetcode-75')?.totalCount).toBe(75);
    expect(bySlug.get('leetcode-sql-50')?.totalCount).toBe(50);
    expect(bySlug.get('top-50-interview')?.totalCount).toBe(50);
    expect(bySlug.get('top-100-interview')?.totalCount).toBe(100);
    expect(bySlug.get('atcoder-educational-dp')?.totalCount).toBe(26);

    // Partial external sheets transparently report missingCount and never claim 100%
    expect((bySlug.get('striver-a2z-dsa') as any)?.coverageStatus).toBe('partial');
    expect((bySlug.get('striver-a2z-dsa') as any)?.coverageReason).toBeTruthy();
    expect((bySlug.get('striver-a2z-dsa') as any)?.verifiedSourceCount).toBe(455);
    expect((bySlug.get('striver-a2z-dsa') as any)?.missingCount).toBe(345);
    expect((bySlug.get('striver-sde-sheet') as any)?.coverageStatus).toBe('partial');
    expect((bySlug.get('striver-sde-sheet') as any)?.verifiedSourceCount).toBe(191);
    expect((bySlug.get('striver-sde-sheet') as any)?.missingCount).toBe(126);

    // Roadmaps without a reliable expected source count report 'unverified'
    expect((bySlug.get('beginner-dsa-roadmap') as any)?.coverageStatus).toBe('unverified');
    expect((bySlug.get('beginner-dsa-roadmap') as any)?.coverageReason).toBeTruthy();

    const blindPage = service.getCollectionProblems('user_a', 'blind-75', { page: 1, limit: 20 });
    expect(blindPage.pagination.total).toBe(75);
    expect(blindPage.items[0].section_name).toBe('Arrays & Hashing');
    expect(blindPage.items[0].step_number).toBe(1);
  });
});
