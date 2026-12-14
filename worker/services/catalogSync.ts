import { D1Database } from '@cloudflare/workers-types';

export type CatalogPlatform = 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder';

interface CatalogSyncResult {
  platform: string;
  status: string;
  upserted?: number;
  pagesProcessed?: number;
  nextCursor?: string | number | null;
  error?: string;
}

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
}

const TAG_TO_PATTERN: Record<string, string> = {
  array: 'arrays-hashing',
  arrays: 'arrays-hashing',
  'hash table': 'arrays-hashing',
  hashing: 'arrays-hashing',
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
  graph: 'graph-dfs',
  graphs: 'graph-dfs',
  dfs: 'graph-dfs',
  bfs: 'graph-bfs',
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
  sorting: 'arrays-hashing',
  math: 'recursion',
  mathematics: 'recursion',
  'number theory': 'bit-manipulation'
};

export function mapTagsToPatterns(tags: string[]): string[] {
  const matched = new Set<string>();
  for (const tag of tags) {
    const key = tag.trim().toLowerCase();
    if (TAG_TO_PATTERN[key]) matched.add(TAG_TO_PATTERN[key]);
  }
  if (matched.size === 0) matched.add('arrays-hashing');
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
  return { slug: clean.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: clean };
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
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 800 * Math.pow(2, attempt));
        continue;
      }
      return res;
    } catch (err: any) {
      lastError = err;
      await sleep(500 * Math.pow(2, attempt));
    }
  }
  throw lastError || new Error(`Failed to fetch ${url}`);
}

export class CatalogSyncService {
  constructor(private db: D1Database) {}

  async upsertProblemsBatch(problems: CatalogProblemInput[]): Promise<{ upserted: number }> {
    if (problems.length === 0) return { upserted: 0 };
    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [];

    for (const p of problems) {
      const id = `prob_${p.platform}_${p.external_problem_id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO practice_problems
             (id, canonical_key, platform, external_problem_id, title, slug, url, difficulty, topic, topic_tags, pattern_slug, pattern_slugs, company_tags, source_attribution, is_paid_only, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(canonical_key) DO UPDATE SET
               title = excluded.title,
               slug = excluded.slug,
               url = excluded.url,
               difficulty = excluded.difficulty,
               topic = excluded.topic,
               topic_tags = excluded.topic_tags,
               pattern_slug = excluded.pattern_slug,
               pattern_slugs = excluded.pattern_slugs,
               is_paid_only = excluded.is_paid_only,
               updated_at = excluded.updated_at`
          )
          .bind(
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
            now,
            now
          )
      );

      const patSet = new Set<string>([p.pattern_slug, ...(p.pattern_slugs || [])]);
      for (const patSlug of patSet) {
        if (patSlug) {
          stmts.push(
            this.db
              .prepare(
                `INSERT OR IGNORE INTO problem_patterns (id, problem_id, pattern_slug, created_at)
                 SELECT ?, id, ?, ? FROM practice_problems WHERE canonical_key = ? LIMIT 1`
              )
              .bind(`pm_${id}_${patSlug}`, patSlug, now, p.canonical_key)
          );
        }
      }

      for (const compTag of p.company_tags || []) {
        if (compTag && compTag.trim()) {
          const mapped = mapCompanyTag(compTag);
          stmts.push(
            this.db
              .prepare(
                `INSERT OR IGNORE INTO problem_companies (id, problem_id, company_slug, company_name, classification, confidence, source_attribution, created_at)
                 SELECT ?, id, ?, ?, 'frequently_reported', 'medium', ?, ? FROM practice_problems WHERE canonical_key = ? LIMIT 1`
              )
              .bind(`pc_${id}_${mapped.slug}`, mapped.slug, mapped.name, p.source_attribution || 'Platform Tag', now, p.canonical_key)
          );
        }
      }
    }

    for (let i = 0; i < stmts.length; i += 80) {
      await this.db.batch(stmts.slice(i, i + 80));
    }
    return { upserted: problems.length };
  }

  private async updateSyncState(
    platform: CatalogPlatform,
    fields: {
      status: string;
      total_reported_by_platform?: number | null;
      last_cursor?: string | null;
      pages_processed?: number;
      failed_pages?: number;
      last_synced_at?: string | null;
      last_error?: string | null;
      limitation_note?: string | null;
    }
  ) {
    const now = new Date().toISOString();
    const countRow = await this.db
      .prepare('SELECT COUNT(*) as cnt FROM practice_problems WHERE platform = ?')
      .bind(platform)
      .first<{ cnt: number }>();

    await this.db
      .prepare(
        `INSERT INTO catalog_sync_state
         (platform, status, total_reported_by_platform, total_indexed, last_cursor, pages_processed, failed_pages, last_synced_at, last_error, limitation_note, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(platform) DO UPDATE SET
           status = excluded.status,
           total_reported_by_platform = COALESCE(excluded.total_reported_by_platform, catalog_sync_state.total_reported_by_platform),
           total_indexed = excluded.total_indexed,
           last_cursor = COALESCE(excluded.last_cursor, catalog_sync_state.last_cursor),
           pages_processed = COALESCE(excluded.pages_processed, catalog_sync_state.pages_processed),
           failed_pages = COALESCE(excluded.failed_pages, catalog_sync_state.failed_pages),
           last_synced_at = COALESCE(excluded.last_synced_at, catalog_sync_state.last_synced_at),
           last_error = excluded.last_error,
           limitation_note = COALESCE(excluded.limitation_note, catalog_sync_state.limitation_note),
           updated_at = excluded.updated_at`
      )
      .bind(
        platform,
        fields.status,
        fields.total_reported_by_platform ?? null,
        countRow?.cnt || 0,
        fields.last_cursor ?? null,
        fields.pages_processed ?? 0,
        fields.failed_pages ?? 0,
        fields.last_synced_at ?? null,
        fields.last_error ?? null,
        fields.limitation_note ?? null,
        now
      )
      .run();
  }

  async syncCodeforces() {
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    await this.db
      .prepare(`INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'codeforces', 'full', 'running', ?)`)
      .bind(logId, startedAt)
      .run();

    try {
      const res = await fetchWithRetry('https://codeforces.com/api/problemset.problems');
      if (!res.ok) throw new Error(`Codeforces API HTTP ${res.status}`);
      const json: any = await res.json();
      const rawProblems: any[] = json?.result?.problems || [];
      const mapped: CatalogProblemInput[] = rawProblems
        .filter(p => p.contestId && p.index && p.name)
        .map(p => {
          const extId = `${p.contestId}${p.index}`;
          const tags: string[] = Array.isArray(p.tags) && p.tags.length > 0 ? p.tags : ['Implementation'];
          const patterns = mapTagsToPatterns(tags);
          const rating = Number(p.rating || 0);
          return {
            canonical_key: `codeforces:${extId}`,
            platform: 'codeforces',
            external_problem_id: extId,
            title: String(p.name),
            slug: `${p.contestId}/${p.index}`,
            url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
            difficulty: rating > 0 && rating <= 1200 ? 'Easy' : rating > 1800 ? 'Hard' : 'Medium',
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'Codeforces Official API'
          };
        });

      await this.upsertProblemsBatch(mapped);
      const completedAt = new Date().toISOString();
      await this.updateSyncState('codeforces', {
        status: 'completed',
        total_reported_by_platform: mapped.length,
        pages_processed: 1,
        failed_pages: 0,
        last_synced_at: completedAt,
        last_error: null,
        limitation_note: 'Full public Codeforces problemset indexed via official API.'
      });
      await this.db
        .prepare(`UPDATE catalog_sync_logs SET status = 'completed', problems_upserted = ?, pages_processed = 1, completed_at = ? WHERE id = ?`)
        .bind(mapped.length, completedAt, logId)
        .run();
      return { platform: 'codeforces', status: 'completed', upserted: mapped.length };
    } catch (err: any) {
      await this.updateSyncState('codeforces', { status: 'failed', last_error: err.message });
      throw err;
    }
  }

  async syncAtCoder() {
    const logId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    await this.db
      .prepare(`INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, started_at) VALUES (?, 'atcoder', 'full', 'running', ?)`)
      .bind(logId, startedAt)
      .run();

    try {
      const res = await fetchWithRetry('https://kenkoooo.com/atcoder/resources/problems.json');
      if (!res.ok) throw new Error(`AtCoder API HTTP ${res.status}`);
      const rawProblems: any[] = await res.json();
      const mapped: CatalogProblemInput[] = rawProblems
        .filter(p => p.id && p.contest_id && p.title)
        .map(p => {
          const tags = ['Competitive Programming', p.contest_id.startsWith('dp') ? 'Dynamic Programming' : 'Algorithms'];
          const patterns = mapTagsToPatterns(tags);
          return {
            canonical_key: `atcoder:${p.id}`,
            platform: 'atcoder',
            external_problem_id: String(p.id),
            title: String(p.title),
            slug: String(p.id),
            url: `https://atcoder.jp/contests/${p.contest_id}/tasks/${p.id}`,
            difficulty: p.problem_index === 'A' || p.problem_index === 'B' ? 'Easy' : p.problem_index === 'C' || p.problem_index === 'D' ? 'Medium' : 'Hard',
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'AtCoder Problems API'
          };
        });

      await this.upsertProblemsBatch(mapped);
      const completedAt = new Date().toISOString();
      await this.updateSyncState('atcoder', {
        status: 'completed',
        total_reported_by_platform: mapped.length,
        pages_processed: 1,
        failed_pages: 0,
        last_synced_at: completedAt,
        last_error: null,
        limitation_note: 'Full AtCoder problemset indexed via AtCoder Problems public resource.'
      });
      await this.db
        .prepare(`UPDATE catalog_sync_logs SET status = 'completed', problems_upserted = ?, pages_processed = 1, completed_at = ? WHERE id = ?`)
        .bind(mapped.length, completedAt, logId)
        .run();
      return { platform: 'atcoder', status: 'completed', upserted: mapped.length };
    } catch (err: any) {
      await this.updateSyncState('atcoder', { status: 'failed', last_error: err.message });
      throw err;
    }
  }

  async syncPaginatedBatch(platform: 'leetcode' | 'geeksforgeeks' | 'codechef') {
    const state = await this.db
      .prepare('SELECT * FROM catalog_sync_state WHERE platform = ?')
      .bind(platform)
      .first<any>();
    let cursor = parseInt(state?.last_cursor || '0', 10) || (platform === 'geeksforgeeks' ? 1 : 0);
    let pagesProcessed = state?.pages_processed || 0;
    let totalReported: number | null = state?.total_reported_by_platform ?? null;
    let upserted = 0;

    // Process up to 10 pages per Worker request to stay safely within Worker subrequest limits
    for (let i = 0; i < 10; i++) {
      if (platform === 'leetcode') {
        const res = await fetchWithRetry('https://leetcode.com/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com/problemset/' },
          body: JSON.stringify({
            query: `query q($limit: Int, $skip: Int) { problemsetQuestionList: questionList(categorySlug: "", limit: $limit, skip: $skip, filters: {}) { total: totalNum questions: data { title titleSlug difficulty isPaidOnly topicTags { name } } } }`,
            variables: { limit: 100, skip: cursor }
          })
        });
        if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
        const json: any = await res.json();
        const list = json?.data?.problemsetQuestionList;
        if (!list?.questions?.length) {
          await this.updateSyncState('leetcode', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(cursor), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
        totalReported = list.total ?? totalReported;
        const mapped: CatalogProblemInput[] = list.questions.map((q: any) => {
          const tags = q.topicTags?.length ? q.topicTags.map((t: any) => t.name) : ['Algorithms'];
          const patterns = mapTagsToPatterns(tags);
          return {
            canonical_key: `leetcode:${q.titleSlug}`,
            platform: 'leetcode',
            external_problem_id: q.titleSlug,
            title: q.title,
            slug: q.titleSlug,
            url: `https://leetcode.com/problems/${q.titleSlug}/`,
            difficulty: q.difficulty === 'Easy' || q.difficulty === 'Hard' ? q.difficulty : 'Medium',
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'LeetCode Public GraphQL',
            is_paid_only: Boolean(q.isPaidOnly)
          };
        });
        await this.upsertProblemsBatch(mapped);
        upserted += mapped.length;
        cursor += mapped.length;
        pagesProcessed++;
        if (totalReported !== null && cursor >= totalReported) {
          await this.updateSyncState('leetcode', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(cursor), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
      } else if (platform === 'geeksforgeeks') {
        const pageNum = Math.max(1, cursor);
        const res = await fetchWithRetry(`https://practiceapi.geeksforgeeks.org/api/vr/problems/?pageMode=explore&page=${pageNum}&sortBy=submissions`);
        if (!res.ok) throw new Error(`GFG HTTP ${res.status}`);
        const json: any = await res.json();
        const results: any[] = json?.results || [];
        totalReported = json?.total ?? (json?.count > results.length ? json.count : totalReported);
        if (results.length === 0) {
          await this.updateSyncState('geeksforgeeks', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(pageNum), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
        const mapped: CatalogProblemInput[] = results.filter(p => p.slug && p.problem_name).map(p => {
          const tags = p.tags?.topic_tags?.length ? p.tags.topic_tags : ['DSA'];
          const patterns = mapTagsToPatterns(tags);
          const d = String(p.difficulty || '').toLowerCase();
          return {
            canonical_key: `geeksforgeeks:${p.slug}`,
            platform: 'geeksforgeeks',
            external_problem_id: p.slug,
            title: p.problem_name,
            slug: p.slug,
            url: `https://www.geeksforgeeks.org/problems/${p.slug}/1`,
            difficulty: d === 'easy' || d === 'basic' || d === 'school' ? 'Easy' : d === 'hard' ? 'Hard' : 'Medium',
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: p.tags?.company_tags || [],
            source_attribution: 'GeeksforGeeks Practice API'
          };
        });
        await this.upsertProblemsBatch(mapped);
        upserted += mapped.length;
        cursor = pageNum + 1;
        pagesProcessed++;
        if (!json.next) {
          await this.updateSyncState('geeksforgeeks', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(cursor), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
      } else {
        const pageNum = Math.max(1, cursor);
        const res = await fetchWithRetry(`https://www.codechef.com/api/list/problems?limit=100&page=${pageNum}`);
        if (!res.ok) throw new Error(`CodeChef HTTP ${res.status}`);
        const json: any = await res.json();
        const list: any[] = json?.data || [];
        totalReported = json?.count ?? json?.total ?? totalReported;
        if (list.length === 0) {
          await this.updateSyncState('codechef', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(pageNum), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
        const mapped: CatalogProblemInput[] = list.filter(p => p.code).map(p => {
          const tags = p.tags?.length ? p.tags : ['Competitive Programming'];
          const patterns = mapTagsToPatterns(tags);
          const r = Number(p.difficulty_rating || 0);
          return {
            canonical_key: `codechef:${p.code}`,
            platform: 'codechef',
            external_problem_id: p.code,
            title: p.name || p.problem_name || p.code,
            slug: p.code,
            url: `https://www.codechef.com/problems/${p.code}`,
            difficulty: r > 0 && r <= 1200 ? 'Easy' : r >= 1800 ? 'Hard' : 'Medium',
            topic: tags[0],
            topic_tags: tags,
            pattern_slug: patterns[0],
            pattern_slugs: patterns,
            company_tags: [],
            source_attribution: 'CodeChef Public Practice API'
          };
        });
        await this.upsertProblemsBatch(mapped);
        upserted += mapped.length;
        cursor = pageNum + 1;
        pagesProcessed++;
        if (totalReported !== null && pageNum * 100 >= totalReported) {
          await this.updateSyncState('codechef', { status: 'completed', total_reported_by_platform: totalReported, last_cursor: String(cursor), pages_processed: pagesProcessed, last_synced_at: new Date().toISOString() });
          return { platform, status: 'completed', upserted };
        }
      }
    }

    await this.updateSyncState(platform, {
      status: 'partial',
      total_reported_by_platform: totalReported,
      last_cursor: String(cursor),
      pages_processed: pagesProcessed,
      last_synced_at: new Date().toISOString(),
      limitation_note: 'Partial batch synced; trigger sync again to continue from cursor.'
    });
    return { platform, status: 'partial', upserted, nextCursor: cursor };
  }

  async syncPlatform(platform: CatalogPlatform | 'all'): Promise<CatalogSyncResult | CatalogSyncResult[]> {
    if (platform === 'all') {
      const results = [];
      for (const p of ['codeforces', 'atcoder', 'leetcode', 'geeksforgeeks', 'codechef'] as CatalogPlatform[]) {
        try {
          const result = await this.syncPlatform(p);
          results.push(...(Array.isArray(result) ? result : [result]));
        } catch (err: any) {
          results.push({ platform: p, status: 'failed', error: err.message });
        }
      }
      return results;
    }
    if (platform === 'codeforces') return this.syncCodeforces();
    if (platform === 'atcoder') return this.syncAtCoder();
    return this.syncPaginatedBatch(platform);
  }

  async getCoverageReport() {
    const [
      { results: platformCounts },
      { results: syncStates },
      { results: recentLogs },
      { results: topicRows },
      totalRow,
      unmappedRow,
      dupRow
    ] = await Promise.all([
      this.db.prepare('SELECT platform, COUNT(*) as count FROM practice_problems GROUP BY platform').all<{ platform: string; count: number }>(),
      this.db.prepare('SELECT * FROM catalog_sync_state').all<any>(),
      this.db.prepare('SELECT * FROM catalog_sync_logs ORDER BY started_at DESC LIMIT 20').all<any>(),
      this.db.prepare('SELECT topic, COUNT(*) as count FROM practice_problems GROUP BY topic ORDER BY count DESC').all<{ topic: string; count: number }>(),
      this.db.prepare('SELECT COUNT(*) as total FROM practice_problems').first<{ total: number }>(),
      this.db
        .prepare(
          `SELECT COUNT(*) as cnt FROM practice_problems pp
           WHERE NOT EXISTS (SELECT 1 FROM problem_patterns pm WHERE pm.problem_id = pp.id)
             AND (pp.pattern_slug IS NULL OR pp.pattern_slug = '')`
        )
        .first<{ cnt: number }>(),
      this.db
        .prepare(
          `SELECT COUNT(*) as cnt FROM (
             SELECT canonical_key FROM practice_problems GROUP BY canonical_key HAVING COUNT(*) > 1
           )`
        )
        .first<{ cnt: number }>()
    ]);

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
