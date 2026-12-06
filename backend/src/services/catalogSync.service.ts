import crypto from 'crypto';
import { getDb } from '../db/database.js';

export type CatalogPlatform = 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder';

export interface CatalogProblemInput {
  canonical_key: string;
  platform: CatalogPlatform;
  external_problem_id: string;
  title: string;
  slug: string;
  url: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: string;
  topic_tags: string[];
  pattern_slug: string;
  pattern_slugs: string[];
  company_tags: string[];
  source_attribution: string;
  is_paid_only?: boolean;
  published_at?: string | null;
}

const TAG_TO_PATTERN: Record<string, string> = {
  array: 'arrays-hashing',
  arrays: 'arrays-hashing',
  'hash table': 'arrays-hashing',
  hashing: 'arrays-hashing',
  hash: 'arrays-hashing',
  'two pointers': 'two-pointers',
  'sliding window': 'sliding-window',
  'prefix sum': 'prefix-sum',
  'binary search': 'binary-search',
  searching: 'binary-search',
  'linked list': 'linked-lists',
  'linked lists': 'linked-lists',
  stack: 'stack',
  'monotonic stack': 'monotonic-stack',
  queue: 'queue-deque',
  deque: 'queue-deque',
  heap: 'heap-priority-queue',
  'heap (priority queue)': 'heap-priority-queue',
  'priority queue': 'heap-priority-queue',
  recursion: 'recursion',
  backtracking: 'backtracking',
  tree: 'tree-dfs',
  trees: 'tree-dfs',
  'binary tree': 'tree-dfs',
  'binary search tree': 'binary-search-trees',
  bst: 'binary-search-trees',
  graph: 'graph-dfs',
  graphs: 'graph-dfs',
  dfs: 'graph-dfs',
  'depth-first search': 'graph-dfs',
  bfs: 'graph-bfs',
  'breadth-first search': 'graph-bfs',
  'topological sort': 'topological-sorting',
  'union find': 'union-find',
  dsu: 'union-find',
  greedy: 'greedy',
  'dynamic programming': 'dynamic-programming',
  dp: 'dynamic-programming',
  'bit manipulation': 'bit-manipulation',
  bitmasks: 'bit-manipulation',
  trie: 'trie',
  tries: 'trie',
  intervals: 'intervals',
  matrix: 'matrix-traversal',
  string: 'string-algorithms',
  strings: 'string-algorithms',
  'string matching': 'string-algorithms',
  sorting: 'arrays-hashing',
  math: 'recursion',
  mathematics: 'recursion',
  'number theory': 'bit-manipulation'
};

export function mapTagsToPatterns(tags: string[]): string[] {
  const matched = new Set<string>();
  for (const tag of tags) {
    const key = tag.trim().toLowerCase();
    if (TAG_TO_PATTERN[key]) {
      matched.add(TAG_TO_PATTERN[key]);
    }
  }
  if (matched.size === 0) {
    matched.add('arrays-hashing');
  }
  return Array.from(matched);
}

const COMPANY_TAG_TO_SLUG: Record<string, { slug: string; name: string }> = {
  tcs: { slug: 'tcs-nqt', name: 'TCS NQT' },
  'tcs nqt': { slug: 'tcs-nqt', name: 'TCS NQT' },
  infosys: { slug: 'infosys', name: 'Infosys' },
  zoho: { slug: 'zoho', name: 'Zoho' },
  accenture: { slug: 'accenture', name: 'Accenture' },
  cognizant: { slug: 'cognizant', name: 'Cognizant' },
  wipro: { slug: 'wipro', name: 'Wipro' },
  capgemini: { slug: 'capgemini', name: 'Capgemini' },
  hcl: { slug: 'hcl', name: 'HCL' },
  'tech mahindra': { slug: 'tech-mahindra', name: 'Tech Mahindra' },
  amazon: { slug: 'amazon-sde', name: 'Amazon' },
  'amazon sde': { slug: 'amazon-sde', name: 'Amazon' },
  google: { slug: 'google', name: 'Google' },
  microsoft: { slug: 'microsoft', name: 'Microsoft' },
  adobe: { slug: 'adobe', name: 'Adobe' },
  oracle: { slug: 'oracle', name: 'Oracle' },
  walmart: { slug: 'walmart', name: 'Walmart' },
  atlassian: { slug: 'atlassian', name: 'Atlassian' },
  flipkart: { slug: 'flipkart', name: 'Flipkart' },
  uber: { slug: 'uber', name: 'Uber' },
  salesforce: { slug: 'salesforce', name: 'Salesforce' }
};

export function mapCompanyTag(raw: string): { slug: string; name: string } {
  const clean = raw.trim();
  const mapped = COMPANY_TAG_TO_SLUG[clean.toLowerCase()];
  if (mapped) return mapped;
  return {
    slug: clean.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: clean
  };
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchWithRetry(url: string, init: RequestInit = {}, retries = 3): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: {
          'User-Agent': 'CodePulse-CatalogSync/1.0 (+https://codepulse.praga.workers.dev)',
          Accept: 'application/json',
          ...(init.headers || {})
        }
      });
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '0', 10);
        const waitMs = retryAfter > 0 ? retryAfter * 1000 : 800 * Math.pow(2, attempt);
        await sleep(waitMs);
        continue;
      }
      return res;
    } catch (err: any) {
      lastError = err;
      await sleep(600 * Math.pow(2, attempt));
    }
  }
  throw lastError || new Error(`Failed to fetch ${url} after ${retries} attempts`);
}

export class CatalogSyncService {
  upsertProblemsBatch(problems: CatalogProblemInput[]): { upserted: number; inserted: number } {
    if (problems.length === 0) return { upserted: 0, inserted: 0 };
    const db = getDb();
    const now = new Date().toISOString();

    const checkStmt = db.prepare('SELECT id FROM practice_problems WHERE canonical_key = ?');
    const insertTopicStmt = db.prepare(
      `INSERT OR IGNORE INTO practice_topics (id, slug, name, description, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    const insertPatternMapStmt = db.prepare(
      `INSERT OR IGNORE INTO problem_patterns (id, problem_id, pattern_slug, created_at)
       VALUES (?, ?, ?, ?)`
    );
    const insertCompanyMapStmt = db.prepare(
      `INSERT OR IGNORE INTO problem_companies (id, problem_id, company_slug, company_name, classification, confidence, source_attribution, created_at)
       VALUES (?, ?, ?, ?, 'frequently_reported', 'medium', ?, ?)`
    );
    const upsertStmt = db.prepare(
      `INSERT INTO practice_problems
       (id, canonical_key, platform, external_problem_id, title, slug, url, difficulty, topic, topic_tags, pattern_slug, pattern_slugs, company_tags, source_attribution, is_paid_only, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(canonical_key) DO UPDATE SET
         title = excluded.title,
         slug = excluded.slug,
         url = excluded.url,
         difficulty = excluded.difficulty,
         topic = excluded.topic,
         topic_tags = excluded.topic_tags,
         pattern_slug = excluded.pattern_slug,
         pattern_slugs = excluded.pattern_slugs,
         company_tags = CASE
           WHEN excluded.company_tags IS NOT NULL AND excluded.company_tags != '[]' THEN excluded.company_tags
           ELSE practice_problems.company_tags
         END,
         is_paid_only = excluded.is_paid_only,
         updated_at = excluded.updated_at`
    );

    let inserted = 0;
    const seenTopics = new Set<string>();

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const p of problems) {
        const existing = checkStmt.get(p.canonical_key);
        if (!existing) inserted++;
        const id = `prob_${p.platform}_${p.external_problem_id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);

        for (const t of p.topic_tags) {
          const clean = t.trim();
          if (clean && !seenTopics.has(clean)) {
            seenTopics.add(clean);
            const tSlug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            insertTopicStmt.run(`top_${tSlug}`, tSlug, clean, `${clean} practice problems`, now);
          }
        }

        upsertStmt.run(
          id,
          p.canonical_key,
          p.platform,
          p.external_problem_id,
          p.title,
          p.slug,
          p.url,
          p.difficulty,
          p.topic,
          JSON.stringify(p.topic_tags),
          p.pattern_slug,
          JSON.stringify(p.pattern_slugs),
          JSON.stringify(p.company_tags),
          p.source_attribution,
          p.is_paid_only ? 1 : 0,
          p.published_at || null,
          now,
          now
        );

        const patSet = new Set<string>([p.pattern_slug, ...(p.pattern_slugs || [])]);
        for (const patSlug of patSet) {
          if (patSlug) {
            insertPatternMapStmt.run(`pm_${id}_${patSlug}`, id, patSlug, now);
          }
        }

        for (const compTag of p.company_tags || []) {
          if (compTag && compTag.trim()) {
            const mapped = mapCompanyTag(compTag);
            insertCompanyMapStmt.run(
              `pc_${id}_${mapped.slug}`,
              id,
              mapped.slug,
              mapped.name,
              p.source_attribution || 'Platform Tag',
              now
            );
          }
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    return { upserted: problems.length, inserted };
  }

  private updateSyncState(
    platform: CatalogPlatform,
    fields: Partial<{
      status: string;
      total_reported_by_platform: number | null;
      last_cursor: string | null;
      pages_processed: number;
      failed_pages: number;
      last_synced_at: string | null;
      last_error: string | null;
      limitation_note: string | null;
    }>
  ) {
    const db = getDb();
    const now = new Date().toISOString();
    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM practice_problems WHERE platform = ?')
      .get(platform) as { cnt: number };

    db.prepare(
      `INSERT INTO catalog_sync_state
       (platform, status, total_reported_by_platform, total_indexed, last_cursor, pages_processed, failed_pages, last_synced_at, last_error, limitation_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(platform) DO UPDATE SET
         status = COALESCE(excluded.status, catalog_sync_state.status),
         total_reported_by_platform = COALESCE(excluded.total_reported_by_platform, catalog_sync_state.total_reported_by_platform),
         total_indexed = excluded.total_indexed,
         last_cursor = COALESCE(excluded.last_cursor, catalog_sync_state.last_cursor),
         pages_processed = COALESCE(excluded.pages_processed, catalog_sync_state.pages_processed),
         failed_pages = COALESCE(excluded.failed_pages, catalog_sync_state.failed_pages),
         last_synced_at = COALESCE(excluded.last_synced_at, catalog_sync_state.last_synced_at),
         last_error = excluded.last_error,
         limitation_note = COALESCE(excluded.limitation_note, catalog_sync_state.limitation_note),
         updated_at = excluded.updated_at`
    ).run(
      platform,
      fields.status || 'idle',
      fields.total_reported_by_platform ?? null,
      countRow?.cnt || 0,
      fields.last_cursor ?? null,
      fields.pages_processed ?? 0,
      fields.failed_pages ?? 0,
      fields.last_synced_at ?? null,
      fields.last_error ?? null,
      fields.limitation_note ?? null,
      now
    );
  }

  async syncCodeforces(mode: 'full' | 'incremental' = 'full') {
    const db = getDb();
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'codeforces', ?, 'running', ?)`
    ).run(logId, mode, startedAt);
    this.updateSyncState('codeforces', { status: 'syncing', last_error: null });

    try {
      const res = await fetchWithRetry('https://codeforces.com/api/problemset.problems');
      if (!res.ok) throw new Error(`Codeforces API HTTP ${res.status}`);
      const json: any = await res.json();
      if (json.status !== 'OK' || !Array.isArray(json.result?.problems)) {
        throw new Error('Unexpected Codeforces API response');
      }

      const rawProblems: any[] = json.result.problems;
      const mapped: CatalogProblemInput[] = rawProblems
        .filter(p => p.contestId && p.index && p.name)
        .map(p => {
          const extId = `${p.contestId}${p.index}`;
          const tags: string[] = Array.isArray(p.tags) && p.tags.length > 0 ? p.tags : ['Implementation'];
          const patterns = mapTagsToPatterns(tags);
          const rating = Number(p.rating || 0);
          const difficulty: 'Easy' | 'Medium' | 'Hard' =
            rating > 0 && rating <= 1200 ? 'Easy' : rating > 1800 ? 'Hard' : 'Medium';

          return {
            canonical_key: `codeforces:${extId}`,
            platform: 'codeforces',
            external_problem_id: extId,
            title: String(p.name),
            slug: `${p.contestId}/${p.index}`,
            url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
            difficulty,
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'Codeforces Official API'
          };
        });

      const { upserted, inserted } = this.upsertProblemsBatch(mapped);
      const completedAt = new Date().toISOString();
      this.updateSyncState('codeforces', {
        status: 'completed',
        total_reported_by_platform: mapped.length,
        pages_processed: 1,
        failed_pages: 0,
        last_synced_at: completedAt,
        last_error: null,
        limitation_note: 'Full public Codeforces problemset indexed via official API.'
      });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'completed', problems_upserted = ?, new_problems_added = ?, pages_processed = 1, completed_at = ? WHERE id = ?`
      ).run(upserted, inserted, completedAt, logId);

      return { platform: 'codeforces', status: 'completed', upserted, inserted, pagesProcessed: 1, failedPages: 0 };
    } catch (err: any) {
      const completedAt = new Date().toISOString();
      this.updateSyncState('codeforces', { status: 'failed', last_error: err.message });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?`
      ).run(completedAt, err.message, logId);
      throw err;
    }
  }

  async syncAtCoder(mode: 'full' | 'incremental' = 'full') {
    const db = getDb();
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'atcoder', ?, 'running', ?)`
    ).run(logId, mode, startedAt);
    this.updateSyncState('atcoder', { status: 'syncing', last_error: null });

    try {
      const [probRes, modelRes] = await Promise.all([
        fetchWithRetry('https://kenkoooo.com/atcoder/resources/problems.json'),
        fetchWithRetry('https://kenkoooo.com/atcoder/resources/problem-models.json').catch(() => null)
      ]);
      if (!probRes.ok) throw new Error(`AtCoder Problems API HTTP ${probRes.status}`);
      const rawProblems: any[] = await probRes.json();
      const models: Record<string, any> = modelRes && modelRes.ok ? await modelRes.json() : {};

      const mapped: CatalogProblemInput[] = rawProblems
        .filter(p => p.id && p.contest_id && p.title)
        .map(p => {
          const diffVal = models[p.id]?.difficulty;
          const difficulty: 'Easy' | 'Medium' | 'Hard' =
            typeof diffVal === 'number'
              ? diffVal < 800
                ? 'Easy'
                : diffVal >= 1600
                  ? 'Hard'
                  : 'Medium'
              : p.problem_index === 'A' || p.problem_index === 'B'
                ? 'Easy'
                : p.problem_index === 'C' || p.problem_index === 'D'
                  ? 'Medium'
                  : 'Hard';
          const tags = ['Competitive Programming', p.contest_id.startsWith('dp') ? 'Dynamic Programming' : 'Algorithms'];
          const patterns = mapTagsToPatterns(tags);

          return {
            canonical_key: `atcoder:${p.id}`,
            platform: 'atcoder',
            external_problem_id: String(p.id),
            title: String(p.title),
            slug: String(p.id),
            url: `https://atcoder.jp/contests/${p.contest_id}/tasks/${p.id}`,
            difficulty,
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'AtCoder Problems API'
          };
        });

      const { upserted, inserted } = this.upsertProblemsBatch(mapped);
      const completedAt = new Date().toISOString();
      this.updateSyncState('atcoder', {
        status: 'completed',
        total_reported_by_platform: mapped.length,
        pages_processed: 1,
        failed_pages: 0,
        last_synced_at: completedAt,
        last_error: null,
        limitation_note: 'Full AtCoder problemset indexed via AtCoder Problems public resource.'
      });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'completed', problems_upserted = ?, new_problems_added = ?, pages_processed = 1, completed_at = ? WHERE id = ?`
      ).run(upserted, inserted, completedAt, logId);

      return { platform: 'atcoder', status: 'completed', upserted, inserted, pagesProcessed: 1, failedPages: 0 };
    } catch (err: any) {
      const completedAt = new Date().toISOString();
      this.updateSyncState('atcoder', { status: 'failed', last_error: err.message });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?`
      ).run(completedAt, err.message, logId);
      throw err;
    }
  }

  async syncLeetCode(mode: 'full' | 'incremental' = 'full') {
    const db = getDb();
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'leetcode', ?, 'running', ?)`
    ).run(logId, mode, startedAt);
    this.updateSyncState('leetcode', { status: 'syncing', last_error: null });

    const query = `
      query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
        problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
          total: totalNum
          questions: data {
            frontendQuestionId: questionFrontendId
            title
            titleSlug
            difficulty
            paidOnly: isPaidOnly
            topicTags { name slug }
          }
        }
      }
    `;

    let skip = 0;
    const pageSize = 100;
    let totalReported: number | null = null;
    let pagesProcessed = 0;
    let failedPages = 0;
    let totalUpserted = 0;
    let totalInserted = 0;
    let lastError: string | null = null;

    try {
      while (true) {
        try {
          const res = await fetchWithRetry('https://leetcode.com/graphql', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com/problemset/' },
            body: JSON.stringify({
              query,
              variables: { categorySlug: '', limit: pageSize, skip, filters: {} }
            })
          });
          if (!res.ok) throw new Error(`LeetCode GraphQL HTTP ${res.status}`);
          const json: any = await res.json();
          const list = json?.data?.problemsetQuestionList;
          if (!list || !Array.isArray(list.questions)) {
            throw new Error('Malformed LeetCode GraphQL response');
          }

          if (typeof list.total === 'number') totalReported = list.total;
          const questions: any[] = list.questions;
          if (questions.length === 0) break;

          const mapped: CatalogProblemInput[] = questions.map(q => {
            const tags = Array.isArray(q.topicTags) && q.topicTags.length > 0
              ? q.topicTags.map((t: any) => String(t.name))
              : ['Algorithms'];
            const patterns = mapTagsToPatterns(tags);
            const diff: 'Easy' | 'Medium' | 'Hard' =
              q.difficulty === 'Easy' || q.difficulty === 'Hard' ? q.difficulty : 'Medium';

            return {
              canonical_key: `leetcode:${q.titleSlug}`,
              platform: 'leetcode',
              external_problem_id: String(q.titleSlug),
              title: String(q.title),
              slug: String(q.titleSlug),
              url: `https://leetcode.com/problems/${q.titleSlug}/`,
              difficulty: diff,
              topic: tags[0],
              topic_tags: tags,
              pattern_slug: patterns[0],
              pattern_slugs: patterns,
              company_tags: [],
              source_attribution: 'LeetCode Public GraphQL',
              is_paid_only: Boolean(q.paidOnly)
            };
          });

          const resBatch = this.upsertProblemsBatch(mapped);
          totalUpserted += resBatch.upserted;
          totalInserted += resBatch.inserted;
          pagesProcessed++;

          this.updateSyncState('leetcode', {
            status: 'syncing',
            total_reported_by_platform: totalReported,
            last_cursor: String(skip + questions.length),
            pages_processed: pagesProcessed,
            failed_pages: failedPages
          });

          if (mode === 'incremental' && resBatch.inserted === 0 && pagesProcessed >= 2) {
            break;
          }

          skip += questions.length;
          if (totalReported !== null && skip >= totalReported) break;
          await sleep(200);
        } catch (pageErr: any) {
          failedPages++;
          lastError = pageErr.message;
          skip += pageSize;
          if (failedPages >= 3 || (totalReported !== null && skip >= totalReported)) break;
        }
      }

      const finalStatus = failedPages > 0 ? (pagesProcessed > 0 ? 'partial' : 'failed') : 'completed';
      const completedAt = new Date().toISOString();
      this.updateSyncState('leetcode', {
        status: finalStatus,
        total_reported_by_platform: totalReported,
        last_cursor: String(skip),
        pages_processed: pagesProcessed,
        failed_pages: failedPages,
        last_synced_at: completedAt,
        last_error: lastError,
        limitation_note: 'Problem metadata & URLs indexed via public GraphQL; paid-only descriptions are not fetched.'
      });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = ?, problems_upserted = ?, new_problems_added = ?, pages_processed = ?, failed_pages = ?, completed_at = ?, error_message = ? WHERE id = ?`
      ).run(finalStatus, totalUpserted, totalInserted, pagesProcessed, failedPages, completedAt, lastError, logId);

      return { platform: 'leetcode', status: finalStatus, upserted: totalUpserted, inserted: totalInserted, pagesProcessed, failedPages };
    } catch (err: any) {
      const completedAt = new Date().toISOString();
      this.updateSyncState('leetcode', { status: 'failed', last_error: err.message });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?`
      ).run(completedAt, err.message, logId);
      throw err;
    }
  }

  async syncGeeksforGeeks(mode: 'full' | 'incremental' = 'full') {
    const db = getDb();
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'geeksforgeeks', ?, 'running', ?)`
    ).run(logId, mode, startedAt);
    this.updateSyncState('geeksforgeeks', { status: 'syncing', last_error: null });

    let page = 1;
    let totalReported: number | null = null;
    let pagesProcessed = 0;
    let failedPages = 0;
    let totalUpserted = 0;
    let totalInserted = 0;
    let lastError: string | null = null;

    try {
      while (true) {
        try {
          const url = `https://practiceapi.geeksforgeeks.org/api/vr/problems/?pageMode=explore&page=${page}&sortBy=submissions`;
          const res = await fetchWithRetry(url);
          if (!res.ok) throw new Error(`GFG API HTTP ${res.status}`);
          const json: any = await res.json();
          const results: any[] = Array.isArray(json?.results) ? json.results : [];
          if (typeof json?.total === 'number') totalReported = json.total;
          else if (typeof json?.count === 'number' && json.count > results.length) totalReported = json.count;
          if (results.length === 0) break;

          const mapped: CatalogProblemInput[] = results
            .filter(p => p.slug && p.problem_name)
            .map(p => {
              const rawTags: string[] = Array.isArray(p.tags?.topic_tags) && p.tags.topic_tags.length > 0
                ? p.tags.topic_tags.map((t: any) => String(t))
                : ['DSA'];
              const companies: string[] = Array.isArray(p.tags?.company_tags)
                ? p.tags.company_tags.map((c: any) => String(c))
                : [];
              const patterns = mapTagsToPatterns(rawTags);
              const rawDiff = String(p.difficulty || '').toLowerCase();
              const difficulty: 'Easy' | 'Medium' | 'Hard' =
                rawDiff === 'easy' || rawDiff === 'basic' || rawDiff === 'school'
                  ? 'Easy'
                  : rawDiff === 'hard'
                    ? 'Hard'
                    : 'Medium';

              return {
                canonical_key: `geeksforgeeks:${p.slug}`,
                platform: 'geeksforgeeks',
                external_problem_id: String(p.slug),
                title: String(p.problem_name),
                slug: String(p.slug),
                url: `https://www.geeksforgeeks.org/problems/${p.slug}/1`,
                difficulty,
                topic: rawTags[0],
                topic_tags: rawTags,
                pattern_slug: patterns[0],
                pattern_slugs: patterns,
                company_tags: companies,
                source_attribution: 'GeeksforGeeks Practice API'
              };
            });

          const resBatch = this.upsertProblemsBatch(mapped);
          totalUpserted += resBatch.upserted;
          totalInserted += resBatch.inserted;
          pagesProcessed++;

          this.updateSyncState('geeksforgeeks', {
            status: 'syncing',
            total_reported_by_platform: totalReported,
            last_cursor: String(page),
            pages_processed: pagesProcessed,
            failed_pages: failedPages
          });

          if (!json.next || (mode === 'incremental' && resBatch.inserted === 0 && pagesProcessed >= 2)) {
            break;
          }
          page++;
          await sleep(180);
        } catch (pageErr: any) {
          failedPages++;
          lastError = pageErr.message;
          page++;
          if (failedPages >= 3) break;
        }
      }

      const finalStatus = failedPages > 0 ? (pagesProcessed > 0 ? 'partial' : 'failed') : 'completed';
      const completedAt = new Date().toISOString();
      this.updateSyncState('geeksforgeeks', {
        status: finalStatus,
        total_reported_by_platform: totalReported,
        last_cursor: String(page),
        pages_processed: pagesProcessed,
        failed_pages: failedPages,
        last_synced_at: completedAt,
        last_error: lastError,
        limitation_note: 'Indexed via GeeksforGeeks Practice public explore API.'
      });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = ?, problems_upserted = ?, new_problems_added = ?, pages_processed = ?, failed_pages = ?, completed_at = ?, error_message = ? WHERE id = ?`
      ).run(finalStatus, totalUpserted, totalInserted, pagesProcessed, failedPages, completedAt, lastError, logId);

      return { platform: 'geeksforgeeks', status: finalStatus, upserted: totalUpserted, inserted: totalInserted, pagesProcessed, failedPages };
    } catch (err: any) {
      const completedAt = new Date().toISOString();
      this.updateSyncState('geeksforgeeks', { status: 'failed', last_error: err.message });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?`
      ).run(completedAt, err.message, logId);
      throw err;
    }
  }

  async syncCodeChef(mode: 'full' | 'incremental' = 'full') {
    const db = getDb();
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'codechef', ?, 'running', ?)`
    ).run(logId, mode, startedAt);
    this.updateSyncState('codechef', { status: 'syncing', last_error: null });

    let page = 1;
    const limit = 100;
    let totalReported: number | null = null;
    let pagesProcessed = 0;
    let failedPages = 0;
    let totalUpserted = 0;
    let totalInserted = 0;
    let lastError: string | null = null;
    let lastPageSignature = '';

    try {
      while (true) {
        try {
          const url = `https://www.codechef.com/api/list/problems?limit=${limit}&page=${page}`;
          const res = await fetchWithRetry(url);
          if (!res.ok) throw new Error(`CodeChef API HTTP ${res.status}`);
          const json: any = await res.json();
          const list: any[] = Array.isArray(json?.data) ? json.data : [];
          if (typeof json?.count === 'number') totalReported = json.count;
          else if (typeof json?.total === 'number') totalReported = json.total;
          if (list.length === 0) break;

          const sig = list.slice(0, 3).map(p => p.code).join(',');
          if (sig && sig === lastPageSignature) {
            break;
          }
          lastPageSignature = sig;

          const mapped: CatalogProblemInput[] = list
            .filter(p => p.code && (p.name || p.problem_name))
            .map(p => {
              const code = String(p.code);
              const title = String(p.name || p.problem_name);
              const rawTags: string[] = Array.isArray(p.tags) && p.tags.length > 0
                ? p.tags.map((t: any) => String(t))
                : ['Competitive Programming'];
              const patterns = mapTagsToPatterns(rawTags);
              const diffRating = Number(p.difficulty_rating || 0);
              const difficulty: 'Easy' | 'Medium' | 'Hard' =
                diffRating > 0 && diffRating <= 1200 ? 'Easy' : diffRating >= 1800 ? 'Hard' : 'Medium';

              return {
                canonical_key: `codechef:${code}`,
                platform: 'codechef',
                external_problem_id: code,
                title,
                slug: code,
                url: `https://www.codechef.com/problems/${code}`,
                difficulty,
                topic: rawTags[0],
                topic_tags: rawTags,
                pattern_slug: patterns[0],
                pattern_slugs: patterns,
                company_tags: [],
                source_attribution: 'CodeChef Public Practice API'
              };
            });

          const resBatch = this.upsertProblemsBatch(mapped);
          totalUpserted += resBatch.upserted;
          totalInserted += resBatch.inserted;
          pagesProcessed++;

          this.updateSyncState('codechef', {
            status: 'syncing',
            total_reported_by_platform: totalReported,
            last_cursor: String(page),
            pages_processed: pagesProcessed,
            failed_pages: failedPages
          });

          if (mode === 'incremental' && resBatch.inserted === 0 && pagesProcessed >= 2) {
            break;
          }
          page++;
          if (totalReported !== null && (page - 1) * limit >= totalReported) break;
          await sleep(250);
        } catch (pageErr: any) {
          failedPages++;
          lastError = pageErr.message;
          page++;
          if (failedPages >= 3 || (totalReported !== null && (page - 1) * limit >= totalReported)) break;
        }
      }

      const finalStatus = failedPages > 0 ? (pagesProcessed > 0 ? 'partial' : 'failed') : 'completed';
      const completedAt = new Date().toISOString();
      this.updateSyncState('codechef', {
        status: finalStatus,
        total_reported_by_platform: totalReported,
        last_cursor: String(page),
        pages_processed: pagesProcessed,
        failed_pages: failedPages,
        last_synced_at: completedAt,
        last_error: lastError,
        limitation_note: 'Indexed via CodeChef public practice list API (page-based).'
      });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = ?, problems_upserted = ?, new_problems_added = ?, pages_processed = ?, failed_pages = ?, completed_at = ?, error_message = ? WHERE id = ?`
      ).run(finalStatus, totalUpserted, totalInserted, pagesProcessed, failedPages, completedAt, lastError, logId);

      return { platform: 'codechef', status: finalStatus, upserted: totalUpserted, inserted: totalInserted, pagesProcessed, failedPages };
    } catch (err: any) {
      const completedAt = new Date().toISOString();
      this.updateSyncState('codechef', { status: 'failed', last_error: err.message });
      db.prepare(
        `UPDATE catalog_sync_logs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?`
      ).run(completedAt, err.message, logId);
      throw err;
    }
  }

  async syncPlatform(platform: CatalogPlatform | 'all', mode: 'full' | 'incremental' = 'full') {
    if (platform === 'all') {
      const results = [];
      for (const p of ['codeforces', 'atcoder', 'leetcode', 'geeksforgeeks', 'codechef'] as CatalogPlatform[]) {
        try {
          results.push(await this.syncPlatform(p, mode));
        } catch (err: any) {
          results.push({ platform: p, status: 'failed', error: err.message });
        }
      }
      return results;
    }

    switch (platform) {
      case 'codeforces':
        return this.syncCodeforces(mode);
      case 'atcoder':
        return this.syncAtCoder(mode);
      case 'leetcode':
        return this.syncLeetCode(mode);
      case 'geeksforgeeks':
        return this.syncGeeksforGeeks(mode);
      case 'codechef':
        return this.syncCodeChef(mode);
    }
  }

  getCoverageReport() {
    const db = getDb();
    const platformCounts = db
      .prepare('SELECT platform, COUNT(*) as count FROM practice_problems GROUP BY platform')
      .all() as Array<{ platform: string; count: number }>;

    const syncStates = db
      .prepare('SELECT * FROM catalog_sync_state')
      .all() as Array<any>;

    const recentLogs = db
      .prepare('SELECT * FROM catalog_sync_logs ORDER BY started_at DESC LIMIT 20')
      .all() as Array<any>;

    const topicRows = db
      .prepare('SELECT topic, COUNT(*) as count FROM practice_problems GROUP BY topic ORDER BY count DESC')
      .all() as Array<{ topic: string; count: number }>;

    const totalRow = db
      .prepare('SELECT COUNT(*) as total FROM practice_problems')
      .get() as { total: number };

    const unmappedRow = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM practice_problems pp
         WHERE NOT EXISTS (SELECT 1 FROM problem_patterns pm WHERE pm.problem_id = pp.id)
           AND (pp.pattern_slug IS NULL OR pp.pattern_slug = '')`
      )
      .get() as { cnt: number };

    const dupRow = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM (
           SELECT canonical_key FROM practice_problems GROUP BY canonical_key HAVING COUNT(*) > 1
         )`
      )
      .get() as { cnt: number };

    const countMap = new Map(platformCounts.map(r => [r.platform, r.count]));
    const stateMap = new Map(syncStates.map(s => [s.platform, s]));

    const platforms = (['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder', 'hackerrank', 'hackerearth'] as const).map(
      slug => {
        const st = stateMap.get(slug);
        return {
          platform: slug,
          indexedCount: countMap.get(slug) || 0,
          totalReportedByPlatform: st?.total_reported_by_platform ?? null,
          status: st?.status || 'idle',
          pagesProcessed: st?.pages_processed || 0,
          failedPages: st?.failed_pages || 0,
          lastSyncedAt: st?.last_synced_at || null,
          lastError: st?.last_error || null,
          limitationNote: st?.limitation_note || null
        };
      }
    );

    return {
      totalUniqueProblems: totalRow?.total || 0,
      problemsWithoutPatternMappings: unmappedRow?.cnt || 0,
      duplicateRecords: dupRow?.cnt || 0,
      platforms,
      topicCounts: topicRows,
      recentLogs
    };
  }
}
