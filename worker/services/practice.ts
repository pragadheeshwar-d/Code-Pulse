import { D1Database } from '@cloudflare/workers-types';
import {
  PRACTICE_PLATFORMS,
  PRACTICE_PATTERNS,
  PRACTICE_PROBLEMS,
  PRACTICE_COLLECTIONS,
  PracticeProblemDef,
  PracticePlatformSlug
} from '../data/practiceCatalog';
import {
  ALL_CURATED_ENTRIES,
  BLIND_75_ENTRIES,
  NEETCODE_EXTRA_75_ENTRIES,
  LEETCODE_75_ENTRIES,
  LEETCODE_SQL_50_ENTRIES,
  ATCODER_EDP_26_ENTRIES,
  TOP_INTERVIEW_EXTRA_ENTRIES,
  CuratedProblemEntry,
  entryCanonicalKey,
  entryToUrl
} from '../data/problemSetsData';
import { mapCompanyTag } from './catalogSync';

export type PracticeStatus = 'unsolved' | 'attempted' | 'solved' | 'revision';

export interface EnrichedPracticeProblem extends PracticeProblemDef {
  status: PracticeStatus;
  progress_source: 'synced' | 'manual' | 'none';
  solved_at?: string | null;
  last_practiced_at?: string | null;
}

export interface PracticeRecommendation {
  problem: EnrichedPracticeProblem;
  category:
    | 'Smart Next Problem'
    | 'Continue Learning'
    | 'Improve Weak Topics'
    | 'Never Attempted'
    | 'Revision'
    | 'Difficulty Progression'
    | 'Daily Challenge';
  reason: string;
  score: number;
}

let catalogSeededInIsolate = false;
let companyMappingsBackfilledInIsolate = false;
let cachedPatternCatalogStats: {
  fetchedAt: number;
  totalUnique: number;
  byPattern: Map<string, { total_count: number; beginner_count: number; intermediate_count: number; advanced_count: number }>;
} | null = null;
let cachedPracticeTopics: { fetchedAt: number; names: string[] } | null = null;
let cachedPlatformCounts: { fetchedAt: number; counts: Map<string, number> } | null = null;
const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;

function normalizeKey(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const TOPIC_TO_PATTERNS: Record<string, string[]> = {
  array: ['arrays-hashing', 'two-pointers', 'sliding-window', 'prefix-sum'],
  arrays: ['arrays-hashing', 'two-pointers', 'sliding-window', 'prefix-sum'],
  hashing: ['arrays-hashing', 'prefix-sum'],
  hashtable: ['arrays-hashing'],
  string: ['string-algorithms', 'two-pointers', 'sliding-window'],
  strings: ['string-algorithms', 'two-pointers', 'sliding-window'],
  twopointers: ['two-pointers', 'fast-slow-pointers'],
  slidingwindow: ['sliding-window'],
  prefixsum: ['prefix-sum'],
  binarysearch: ['binary-search'],
  linkedlist: ['linked-lists', 'fast-slow-pointers'],
  linkedlists: ['linked-lists', 'fast-slow-pointers'],
  stack: ['stack', 'monotonic-stack'],
  monotonicstack: ['monotonic-stack'],
  queue: ['queue-deque'],
  heap: ['heap-priority-queue'],
  priorityqueue: ['heap-priority-queue'],
  recursion: ['recursion', 'backtracking'],
  backtracking: ['backtracking'],
  tree: ['tree-dfs', 'tree-bfs', 'binary-search-trees'],
  trees: ['tree-dfs', 'tree-bfs', 'binary-search-trees'],
  binarytree: ['tree-dfs', 'tree-bfs'],
  binarysearchtree: ['binary-search-trees'],
  graph: ['graph-dfs', 'graph-bfs', 'topological-sorting', 'union-find'],
  graphs: ['graph-dfs', 'graph-bfs', 'topological-sorting', 'union-find'],
  bfs: ['graph-bfs', 'tree-bfs'],
  dfs: ['graph-dfs', 'tree-dfs'],
  topologicalsort: ['topological-sorting'],
  unionfind: ['union-find'],
  greedy: ['greedy', 'intervals'],
  dynamicprogramming: ['dynamic-programming', '1d-dp', '2d-dp', 'knapsack'],
  dp: ['dynamic-programming', '1d-dp', '2d-dp', 'knapsack'],
  bitmanipulation: ['bit-manipulation'],
  trie: ['trie'],
  intervals: ['intervals'],
  matrix: ['matrix-traversal'],
  math: ['recursion', 'bit-manipulation']
};

export class PracticeService {
  constructor(private db: D1Database) {}

  async ensureCatalogSeeded(): Promise<void> {
    if (catalogSeededInIsolate) return;

    const seedMarker = await this.db
      .prepare("SELECT status, total_indexed FROM catalog_sync_state WHERE platform = '__seed_v1__' LIMIT 1")
      .first<{ status: string; total_indexed: number }>();

    if (seedMarker && seedMarker.status === 'completed' && seedMarker.total_indexed >= PRACTICE_PROBLEMS.length) {
      catalogSeededInIsolate = true;
      return;
    }

    const [existing, blindCount, sqlCount] = await Promise.all([
      this.db.prepare('SELECT COUNT(*) as cnt FROM practice_problems').first<{ cnt: number }>(),
      this.db.prepare("SELECT COUNT(*) as cnt FROM practice_collection_problems WHERE collection_id = 'col_blind_75'").first<{ cnt: number }>(),
      this.db.prepare("SELECT COUNT(*) as cnt FROM practice_collection_problems WHERE collection_id = 'col_leetcode_sql_50'").first<{ cnt: number }>()
    ]);

    if (
      existing &&
      existing.cnt >= PRACTICE_PROBLEMS.length &&
      blindCount &&
      blindCount.cnt >= 75 &&
      sqlCount &&
      sqlCount.cnt >= 50
    ) {
      const now = new Date().toISOString();
      await this.db
        .prepare(
          `INSERT OR REPLACE INTO catalog_sync_state (platform, status, total_indexed, last_synced_at, updated_at)
           VALUES ('__seed_v1__', 'completed', ?, ?, ?)`
        )
        .bind(PRACTICE_PROBLEMS.length, now, now)
        .run();
      catalogSeededInIsolate = true;
      return;
    }

    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [];

    for (const p of PRACTICE_PLATFORMS) {
      stmts.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO practice_platforms (id, slug, name, base_url, is_sync_supported, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(p.id, p.slug, p.name, p.base_url, p.is_sync_supported ? 1 : 0, now)
      );
    }

    const uniqueTopics = Array.from(new Set(PRACTICE_PROBLEMS.map(pr => pr.topic)));
    for (const topicName of uniqueTopics) {
      const slug = topicName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      stmts.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO practice_topics (id, slug, name, description, created_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(`top_${slug}`, slug, topicName, `${topicName} practice problems`, now)
      );
    }

    for (const pat of PRACTICE_PATTERNS) {
      stmts.push(
        this.db
          .prepare(
            `INSERT OR REPLACE INTO practice_patterns
             (id, slug, name, category, explanation, when_to_use, recognition_signals, display_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            pat.id,
            pat.slug,
            pat.name,
            pat.category,
            pat.explanation,
            pat.when_to_use,
            JSON.stringify(pat.recognition_signals),
            pat.display_order,
            now
          )
      );
    }

    for (const prob of PRACTICE_PROBLEMS) {
      stmts.push(
        this.db
          .prepare(
            `INSERT OR REPLACE INTO practice_problems
             (id, canonical_key, platform, external_problem_id, title, slug, url, difficulty, topic, pattern_slug, company_tags, source_attribution, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            prob.id,
            prob.canonical_key,
            prob.platform,
            prob.external_problem_id,
            prob.title,
            prob.slug,
            prob.url,
            prob.difficulty,
            prob.topic,
            prob.pattern_slug,
            JSON.stringify(prob.company_tags),
            prob.source_attribution,
            now
          )
      );
      stmts.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO problem_patterns (id, problem_id, pattern_slug, created_at)
             VALUES (?, ?, ?, ?)`
          )
          .bind(`pm_${prob.id}_${prob.pattern_slug}`, prob.id, prob.pattern_slug, now)
      );
      for (const compTag of prob.company_tags) {
        const mapped = mapCompanyTag(compTag);
        stmts.push(
          this.db
            .prepare(
              `INSERT OR IGNORE INTO problem_companies (id, problem_id, company_slug, company_name, classification, confidence, source_attribution, created_at)
               VALUES (?, ?, ?, ?, 'recommended', 'curated', ?, ?)`
            )
            .bind(`pc_${prob.id}_${mapped.slug}`, prob.id, mapped.slug, mapped.name, prob.source_attribution, now)
        );
      }
    }

    // Seed all verified curated sheet entries (Blind 75, NeetCode 150, LeetCode 75, SQL 50, AtCoder EDP 26, Top Interview)
    for (const entry of ALL_CURATED_ENTRIES) {
      const cKey = entryCanonicalKey(entry.platform, entry.slug);
      const extId = cKey.split(':')[1] || entry.slug;
      const probId = `prob_${entry.platform}_${extId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      stmts.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO practice_problems
             (id, canonical_key, platform, external_problem_id, title, slug, url, difficulty, topic, topic_tags, pattern_slug, pattern_slugs, company_tags, source_attribution, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'Curated Problem Set', ?)`
          )
          .bind(
            probId,
            cKey,
            entry.platform,
            extId,
            entry.title,
            entry.slug,
            entryToUrl(entry.platform, entry.slug),
            entry.difficulty,
            entry.topic,
            JSON.stringify([entry.topic]),
            entry.pattern_slug,
            JSON.stringify([entry.pattern_slug]),
            now
          )
      );
    }

    // Execute problem inserts first so canonical_key lookup finds existing + newly inserted problems
    for (let i = 0; i < stmts.length; i += 80) {
      await this.db.batch(stmts.slice(i, i + 80));
    }
    stmts.length = 0;

    const { results: allKeyRows } = await this.db
      .prepare('SELECT id, canonical_key FROM practice_problems')
      .all<{ id: string; canonical_key: string }>();
    const keyToId = new Map(allKeyRows.map(r => [r.canonical_key.toLowerCase(), r.id]));

    for (const entry of ALL_CURATED_ENTRIES) {
      const cKey = entryCanonicalKey(entry.platform, entry.slug).toLowerCase();
      const actualId = keyToId.get(cKey);
      if (actualId) {
        stmts.push(
          this.db
            .prepare(`INSERT OR IGNORE INTO problem_patterns (id, problem_id, pattern_slug, created_at) VALUES (?, ?, ?, ?)`)
            .bind(`pm_${actualId}_${entry.pattern_slug}`, actualId, entry.pattern_slug, now)
        );
      }
    }

    const resolveEntries = (entries: CuratedProblemEntry[]) => {
      const seen = new Set<string>();
      const resolved: Array<{ probId: string; entry: CuratedProblemEntry }> = [];
      for (const e of entries) {
        const cKey = entryCanonicalKey(e.platform, e.slug).toLowerCase();
        const probId = keyToId.get(cKey);
        if (probId && !seen.has(probId)) {
          seen.add(probId);
          resolved.push({ probId, entry: e });
        }
      }
      return resolved;
    };

    const neetcode150Entries = [...BLIND_75_ENTRIES, ...NEETCODE_EXTRA_75_ENTRIES];
    const top100Entries = [...BLIND_75_ENTRIES, ...TOP_INTERVIEW_EXTRA_ENTRIES, ...NEETCODE_EXTRA_75_ENTRIES].slice(0, 100);
    const top50Entries = [...BLIND_75_ENTRIES.slice(0, 35), ...TOP_INTERVIEW_EXTRA_ENTRIES.slice(0, 15)];

    const curatedSetEntries: Record<string, CuratedProblemEntry[]> = {
      col_blind_75: BLIND_75_ENTRIES,
      col_neetcode_150: neetcode150Entries,
      col_leetcode_75: LEETCODE_75_ENTRIES,
      col_leetcode_sql_50: LEETCODE_SQL_50_ENTRIES,
      col_top_50: top50Entries,
      col_top_100: top100Entries,
      col_atcoder_edp: ATCODER_EDP_26_ENTRIES,
      col_striver_a2z: [...BLIND_75_ENTRIES, ...TOP_INTERVIEW_EXTRA_ENTRIES],
      col_striver_sde: [...BLIND_75_ENTRIES.slice(0, 45), ...TOP_INTERVIEW_EXTRA_ENTRIES.slice(0, 20)]
    };

    for (const col of PRACTICE_COLLECTIONS) {
      stmts.push(
        this.db
          .prepare(
            `INSERT OR REPLACE INTO practice_collections
             (id, slug, title, collection_type, category, description, duration_days, source_name, source_url, coverage_note, display_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            col.id,
            col.slug,
            col.title,
            col.collection_type,
            col.category,
            col.description,
            col.duration_days ?? null,
            col.source_name,
            col.source_url,
            col.coverage_note,
            col.display_order,
            now
          )
      );

      if (curatedSetEntries[col.id]) {
        const resolved = resolveEntries(curatedSetEntries[col.id]);
        resolved.forEach(({ probId, entry }, idx) => {
          stmts.push(
            this.db
              .prepare(
                `INSERT OR REPLACE INTO practice_collection_problems
                 (id, collection_id, problem_id, order_index, day_number, section_name, step_number, is_confirmed_asked)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                `cp_${col.id}_${probId}`,
                col.id,
                probId,
                idx + 1,
                col.duration_days ? Math.min(col.duration_days, idx + 1) : null,
                entry.section_name,
                entry.step_number,
                0
              )
          );
        });
      } else {
        col.problem_ids.forEach((probId, idx) => {
          stmts.push(
            this.db
              .prepare(
                `INSERT OR IGNORE INTO practice_collection_problems
                 (id, collection_id, problem_id, order_index, day_number, section_name, step_number, is_confirmed_asked)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(
                `cp_${col.id}_${probId}`,
                col.id,
                probId,
                idx + 1,
                col.duration_days ? Math.min(col.duration_days, idx + 1) : null,
                null,
                null,
                0
              )
          );
        });
      }
    }

    // Execute in chunks of 80 for D1 batch limits
    for (let i = 0; i < stmts.length; i += 80) {
      await this.db.batch(stmts.slice(i, i + 80));
    }

    const doneAt = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT OR REPLACE INTO catalog_sync_state (platform, status, total_indexed, last_synced_at, updated_at)
         VALUES ('__seed_v1__', 'completed', ?, ?, ?)`
      )
      .bind(PRACTICE_PROBLEMS.length, doneAt, doneAt)
      .run();

    catalogSeededInIsolate = true;
  }

  private async getUserHistoryContext(userId: string) {
    const [
      { results: connectedAccounts },
      { results: syncedSolves },
      { results: manualProgress },
      { results: topicRows },
      { results: snapshotRows }
    ] = await Promise.all([
      this.db
        .prepare(`SELECT platform, username FROM platform_accounts WHERE user_id = ? AND connection_status = 'connected'`)
        .bind(userId)
        .all<{ platform: string; username: string }>(),
      this.db
        .prepare(
          `SELECT p.platform, p.external_problem_id, p.title, p.slug, p.difficulty, p.topic, up.solved_at
           FROM user_problems up
           JOIN problems p ON up.problem_id = p.id
           WHERE up.user_id = ?`
        )
        .bind(userId)
        .all<{
          platform: string;
          external_problem_id: string;
          title: string;
          slug: string | null;
          difficulty: string;
          topic: string | null;
          solved_at: string;
        }>(),
      this.db
        .prepare(
          `SELECT problem_id, status, source, notes, last_practiced_at, solved_at
           FROM user_practice_progress
           WHERE user_id = ?`
        )
        .bind(userId)
        .all<{
          problem_id: string;
          status: PracticeStatus;
          source: string;
          notes: string | null;
          last_practiced_at: string | null;
          solved_at: string | null;
        }>(),
      this.db
        .prepare(`SELECT topic, SUM(problem_count) as cnt FROM platform_topics WHERE user_id = ? GROUP BY topic`)
        .bind(userId)
        .all<{ topic: string; cnt: number }>(),
      this.db
        .prepare(
          `SELECT s.easy_solved, s.medium_solved, s.hard_solved, s.total_solved
           FROM stat_snapshots s
           INNER JOIN (
             SELECT platform, MAX(recorded_at) as max_rec
             FROM stat_snapshots WHERE user_id = ?
             GROUP BY platform
           ) latest ON s.platform = latest.platform AND s.recorded_at = latest.max_rec
           WHERE s.user_id = ?`
        )
        .bind(userId, userId)
        .all<{ easy_solved: number; medium_solved: number; hard_solved: number; total_solved: number }>()
    ]);

    const syncedByCanonical = new Map<string, { solved_at: string }>();
    const syncedByNormalizedTitle = new Map<string, { solved_at: string }>();

    for (const row of syncedSolves) {
      const cKey1 = `${row.platform}:${row.external_problem_id}`.toLowerCase();
      syncedByCanonical.set(cKey1, { solved_at: row.solved_at });
      if (row.slug) {
        syncedByCanonical.set(`${row.platform}:${row.slug}`.toLowerCase(), { solved_at: row.solved_at });
      }
      if (row.title) {
        syncedByNormalizedTitle.set(normalizeKey(row.title), { solved_at: row.solved_at });
      }
    }

    const manualMap = new Map<string, typeof manualProgress[number]>();
    for (const m of manualProgress) {
      manualMap.set(m.problem_id, m);
    }

    const patternCounts: Record<string, number> = {};
    for (const pat of PRACTICE_PATTERNS) {
      patternCounts[pat.slug] = 0;
    }

    // Count pattern coverage from platform_topics
    for (const t of topicRows) {
      const norm = normalizeKey(t.topic);
      const mapped = TOPIC_TO_PATTERNS[norm] || [];
      for (const patSlug of mapped) {
        patternCounts[patSlug] = (patternCounts[patSlug] || 0) + (t.cnt || 0);
      }
    }

    // Count from synced user_problems topics
    for (const sp of syncedSolves) {
      if (sp.topic) {
        const norm = normalizeKey(sp.topic);
        const mapped = TOPIC_TO_PATTERNS[norm] || [];
        for (const patSlug of mapped) {
          patternCounts[patSlug] = (patternCounts[patSlug] || 0) + 1;
        }
      }
    }

    let easyTotal = 0;
    let mediumTotal = 0;
    let hardTotal = 0;
    let totalSolved = 0;
    for (const snap of snapshotRows) {
      easyTotal += snap.easy_solved || 0;
      mediumTotal += snap.medium_solved || 0;
      hardTotal += snap.hard_solved || 0;
      totalSolved += snap.total_solved || 0;
    }
    if (totalSolved === 0 && syncedSolves.length > 0) {
      totalSolved = syncedSolves.length;
      for (const sp of syncedSolves) {
        if (sp.difficulty === 'Easy') easyTotal++;
        else if (sp.difficulty === 'Medium') mediumTotal++;
        else if (sp.difficulty === 'Hard') hardTotal++;
      }
    }

    const enrichedProblems: EnrichedPracticeProblem[] = PRACTICE_PROBLEMS.map(prob => {
      const manual = manualMap.get(prob.id);
      const synced =
        syncedByCanonical.get(prob.canonical_key.toLowerCase()) ||
        syncedByNormalizedTitle.get(normalizeKey(prob.title));

      let status: PracticeStatus = 'unsolved';
      let progress_source: 'synced' | 'manual' | 'none' = 'none';
      let solved_at: string | null = null;
      let last_practiced_at: string | null = null;

      if (manual) {
        status = manual.status;
        progress_source = manual.source === 'synced' ? 'synced' : 'manual';
        solved_at = manual.solved_at;
        last_practiced_at = manual.last_practiced_at;
      }

      if (synced) {
        // Verified synced solve overrides unsolved/attempted unless explicitly marked for revision
        if (status !== 'revision') {
          status = 'solved';
        }
        progress_source = 'synced';
        solved_at = synced.solved_at;
        // Also credit pattern count for solved catalog problem
        patternCounts[prob.pattern_slug] = Math.max(patternCounts[prob.pattern_slug] || 0, 1);
      } else if (manual?.status === 'solved') {
        patternCounts[prob.pattern_slug] = (patternCounts[prob.pattern_slug] || 0) + 1;
      }

      return {
        ...prob,
        status,
        progress_source,
        solved_at,
        last_practiced_at
      };
    });

    const hasVerifiedSolves = syncedSolves.length > 0 || totalSolved > 0;
    const hasManualProgress = manualProgress.some(m => m.status !== 'unsolved');
    const historyStatus: 'verified' | 'partial' | 'unavailable' =
      hasVerifiedSolves
        ? connectedAccounts.length > 0 && syncedSolves.length === 0
          ? 'partial'
          : 'verified'
        : hasManualProgress
          ? 'partial'
          : 'unavailable';

    return {
      connectedAccounts,
      syncedSolves,
      topicRows,
      patternCounts,
      difficultyCounts: { easy: easyTotal, medium: mediumTotal, hard: hardTotal, total: totalSolved },
      enrichedProblems,
      historyStatus
    };
  }

  async getRecommendations(userId: string) {
    await this.ensureCatalogSeeded();
    const ctx = await this.getUserHistoryContext(userId);
    const { enrichedProblems, patternCounts, difficultyCounts, historyStatus, connectedAccounts, syncedSolves } = ctx;

    const solvedSet = new Set(enrichedProblems.filter(p => p.status === 'solved').map(p => p.id));
    const attemptedProblems = enrichedProblems.filter(p => p.status === 'attempted');
    const revisionCandidates = enrichedProblems.filter(
      p =>
        p.status === 'revision' ||
        (p.status === 'solved' &&
          p.solved_at &&
          Date.now() - new Date(p.solved_at).getTime() > 14 * 86400000)
    );

    const unsolved = enrichedProblems.filter(p => p.status === 'unsolved' || p.status === 'attempted');

    // Determine strongest & weakest patterns based on real counts
    const sortedPatterns = [...PRACTICE_PATTERNS].sort(
      (a, b) => (patternCounts[a.slug] || 0) - (patternCounts[b.slug] || 0)
    );
    const neverAttemptedPatterns = sortedPatterns.filter(p => (patternCounts[p.slug] || 0) === 0);
    const practicedPatterns = sortedPatterns.filter(p => (patternCounts[p.slug] || 0) > 0).reverse();
    const strongestPattern = practicedPatterns[0];
    const weakestPracticedPattern = practicedPatterns[practicedPatterns.length - 1];

    // Determine target difficulty based on user's actual difficulty distribution
    let targetDifficulty: 'Easy' | 'Medium' | 'Hard' = 'Easy';
    if (difficultyCounts.total >= 30 && difficultyCounts.medium >= 15) {
      targetDifficulty = 'Hard';
    } else if (difficultyCounts.total >= 5 || difficultyCounts.easy >= 3) {
      targetDifficulty = 'Medium';
    }

    const usedIds = new Set<string>();
    const recommendations: PracticeRecommendation[] = [];

    const pickProblem = (
      candidates: EnrichedPracticeProblem[],
      preferredDiff?: 'Easy' | 'Medium' | 'Hard'
    ): EnrichedPracticeProblem | undefined => {
      const available = candidates.filter(p => !usedIds.has(p.id) && !solvedSet.has(p.id));
      if (available.length === 0) return undefined;
      if (preferredDiff) {
        const diffMatch = available.find(p => p.difficulty === preferredDiff);
        if (diffMatch) return diffMatch;
      }
      return available[0];
    };

    // 1. Smart Next Problem
    const smartTargetPattern = neverAttemptedPatterns[0] || weakestPracticedPattern || PRACTICE_PATTERNS[0];
    const smartPick =
      pickProblem(
        unsolved.filter(p => p.pattern_slug === smartTargetPattern.slug),
        targetDifficulty
      ) || pickProblem(unsolved, targetDifficulty);

    if (smartPick) {
      usedIds.add(smartPick.id);
      let reason = '';
      if (historyStatus === 'unavailable') {
        reason = `Recommended foundational ${smartPick.difficulty} problem in ${smartTargetPattern.name}. Connect a platform or mark problems to unlock history-driven personalization.`;
      } else if (strongestPattern && (patternCounts[smartTargetPattern.slug] || 0) === 0) {
        reason = `You have ${patternCounts[strongestPattern.slug]} recorded solves in ${strongestPattern.name}, while ${smartTargetPattern.name} has 0 recorded practice. This ${smartPick.difficulty} problem builds that pattern.`;
      } else {
        reason = `Matches your ${targetDifficulty} progression tier (${difficultyCounts.easy} Easy / ${difficultyCounts.medium} Medium / ${difficultyCounts.hard} Hard recorded) in ${smartTargetPattern.name}.`;
      }
      recommendations.push({
        problem: smartPick,
        category: 'Smart Next Problem',
        reason,
        score: 98
      });
    }

    // 2. Continue Learning
    const continuePick =
      pickProblem(attemptedProblems) ||
      (practicedPatterns.length > 0
        ? pickProblem(unsolved.filter(p => p.pattern_slug === practicedPatterns[0].slug), targetDifficulty)
        : pickProblem(unsolved, 'Easy'));

    if (continuePick) {
      usedIds.add(continuePick.id);
      const patName = PRACTICE_PATTERNS.find(p => p.slug === continuePick.pattern_slug)?.name || continuePick.topic;
      const reason =
        continuePick.status === 'attempted'
          ? `You previously marked "${continuePick.title}" as attempted. Completing it reinforces ${patName}.`
          : practicedPatterns.length > 0
            ? `Continues your active momentum in ${patName} (${patternCounts[continuePick.pattern_slug] || 0} recorded solves).`
            : `Start your guided learning path with this ${continuePick.difficulty} ${patName} problem.`;
      recommendations.push({
        problem: continuePick,
        category: 'Continue Learning',
        reason,
        score: 92
      });
    }

    // 3. Improve Weak Topics
    const weakTarget = weakestPracticedPattern || neverAttemptedPatterns[1] || PRACTICE_PATTERNS[2];
    const weakPick = pickProblem(unsolved.filter(p => p.pattern_slug === weakTarget.slug), 'Medium') ||
      pickProblem(unsolved.filter(p => p.pattern_slug === weakTarget.slug));
    if (weakPick) {
      usedIds.add(weakPick.id);
      const count = patternCounts[weakTarget.slug] || 0;
      const reason =
        historyStatus === 'unavailable'
          ? `Strengthens ${weakTarget.name}, a core interview pattern, starting from a ${weakPick.difficulty} problem.`
          : `Your ${weakTarget.name} activity is low (${count} recorded) compared to your strongest area${strongestPattern ? ` (${strongestPattern.name}: ${patternCounts[strongestPattern.slug]})` : ''}.`;
      recommendations.push({
        problem: weakPick,
        category: 'Improve Weak Topics',
        reason,
        score: 89
      });
    }

    // 4. Never Attempted
    const neverPat = neverAttemptedPatterns.find(p => p.slug !== smartTargetPattern.slug) || neverAttemptedPatterns[0];
    if (neverPat) {
      const neverPick = pickProblem(unsolved.filter(p => p.pattern_slug === neverPat.slug), 'Easy') ||
        pickProblem(unsolved.filter(p => p.pattern_slug === neverPat.slug));
      if (neverPick) {
        usedIds.add(neverPick.id);
        recommendations.push({
          problem: neverPick,
          category: 'Never Attempted',
          reason: `You have 0 recorded solves in ${neverPat.name}. This ${neverPick.difficulty} problem introduces the pattern.`,
          score: 85
        });
      }
    }

    // 5. Difficulty Progression
    const nextDiff: 'Easy' | 'Medium' | 'Hard' =
      difficultyCounts.medium >= 10 ? 'Hard' : difficultyCounts.easy >= 3 || difficultyCounts.total >= 5 ? 'Medium' : 'Easy';
    const diffPick = pickProblem(unsolved.filter(p => p.difficulty === nextDiff));
    if (diffPick) {
      usedIds.add(diffPick.id);
      recommendations.push({
        problem: diffPick,
        category: 'Difficulty Progression',
        reason: `Stepping up to ${nextDiff} difficulty based on your current distribution (${difficultyCounts.easy}E / ${difficultyCounts.medium}M / ${difficultyCounts.hard}H).`,
        score: 83
      });
    }

    // 6. Daily Challenge (deterministic by UTC day)
    const dayIndex = Math.floor(Date.now() / 86400000);
    const remainingUnsolved = unsolved.filter(p => !usedIds.has(p.id));
    if (remainingUnsolved.length > 0) {
      const dailyPick = remainingUnsolved[dayIndex % remainingUnsolved.length];
      usedIds.add(dailyPick.id);
      recommendations.push({
        problem: dailyPick,
        category: 'Daily Challenge',
        reason: `Today's curated ${dailyPick.difficulty} challenge on ${dailyPick.platform} (${dailyPick.topic}) — not yet solved in your history.`,
        score: 80
      });
    }

    // 7. Revision (only category allowed to show solved problems)
    for (const rev of revisionCandidates.slice(0, 2)) {
      recommendations.push({
        problem: rev,
        category: 'Revision',
        reason:
          rev.status === 'revision'
            ? `Marked for spaced-repetition revision in your Practice Hub.`
            : `Solved on ${rev.solved_at ? rev.solved_at.split('T')[0] : 'an earlier date'} (>14 days ago). Revisit to retain pattern fluency.`,
        score: 76
      });
    }

    return {
      historyStatus,
      historySummary: {
        connectedPlatforms: connectedAccounts.map(a => a.platform),
        verifiedSolvedProblemsCount: syncedSolves.length,
        totalSnapshotSolved: difficultyCounts.total,
        difficulty: difficultyCounts,
        weakPatterns: sortedPatterns.slice(0, 5).map(p => ({
          slug: p.slug,
          name: p.name,
          count: patternCounts[p.slug] || 0
        })),
        strongestPatterns: practicedPatterns.slice(0, 3).map(p => ({
          slug: p.slug,
          name: p.name,
          count: patternCounts[p.slug] || 0
        }))
      },
      recommendations
    };
  }

  async getPatterns(userId: string) {
    await this.ensureCatalogSeeded();

    // 1. Load or reuse cached catalog-wide pattern counts (non-user-specific)
    const now = Date.now();
    if (!cachedPatternCatalogStats || now - cachedPatternCatalogStats.fetchedAt > CATALOG_CACHE_TTL_MS) {
      const [{ results: aggRows }, globalRow] = await Promise.all([
        this.db
          .prepare(
            `SELECT
               COALESCE(pm.pattern_slug, pp.pattern_slug) as pattern_slug,
               COUNT(DISTINCT pp.id) as total_count,
               SUM(CASE WHEN pp.difficulty = 'Easy' THEN 1 ELSE 0 END) as beginner_count,
               SUM(CASE WHEN pp.difficulty = 'Medium' THEN 1 ELSE 0 END) as intermediate_count,
               SUM(CASE WHEN pp.difficulty = 'Hard' THEN 1 ELSE 0 END) as advanced_count
             FROM practice_problems pp
             LEFT JOIN problem_patterns pm ON pm.problem_id = pp.id
             GROUP BY COALESCE(pm.pattern_slug, pp.pattern_slug)`
          )
          .all<{
            pattern_slug: string;
            total_count: number;
            beginner_count: number;
            intermediate_count: number;
            advanced_count: number;
          }>(),
        this.db
          .prepare(`SELECT COUNT(*) as total_unique FROM practice_problems`)
          .first<{ total_unique: number }>()
      ]);

      cachedPatternCatalogStats = {
        fetchedAt: now,
        totalUnique: globalRow?.total_unique || 0,
        byPattern: new Map(aggRows.map(r => [r.pattern_slug, r]))
      };
    }

    // 2. Fetch only this user's manual progress and synced problems
    const [{ results: manualRows }, { results: syncedRows }] = await Promise.all([
      this.db
        .prepare(`SELECT problem_id, status FROM user_practice_progress WHERE user_id = ?`)
        .bind(userId)
        .all<{ problem_id: string; status: string }>(),
      this.db
        .prepare(
          `SELECT p.platform, p.external_problem_id, p.slug, p.title
           FROM user_problems up
           JOIN problems p ON up.problem_id = p.id
           WHERE up.user_id = ?`
        )
        .bind(userId)
        .all<{ platform: string; external_problem_id: string; slug: string | null; title: string }>()
    ]);

    const revisionIds = new Set(manualRows.filter(r => r.status === 'revision').map(r => r.problem_id));
    const solvedProblemIds = new Set(manualRows.filter(r => r.status === 'solved').map(r => r.problem_id));

    // Match synced problems against practice_problems using indexed lookups in chunks
    if (syncedRows.length > 0) {
      const extIds = Array.from(new Set(syncedRows.map(r => r.external_problem_id).filter(Boolean)));
      const slugs = Array.from(new Set(syncedRows.map(r => r.slug?.toLowerCase()).filter(Boolean) as string[]));
      const syncedKeys = new Set<string>();
      const syncedSlugs = new Set<string>();
      const syncedTitles = new Set<string>();
      for (const sr of syncedRows) {
        syncedKeys.add(`${sr.platform}:${sr.external_problem_id}`.toLowerCase());
        if (sr.slug) syncedSlugs.add(`${sr.platform}:${sr.slug.toLowerCase()}`);
        if (sr.title) syncedTitles.add(`${sr.platform}:${sr.title.toLowerCase()}`);
      }

      const matchedCandidateIds = new Set<string>();
      for (let i = 0; i < extIds.length; i += 60) {
        const chunk = extIds.slice(i, i + 60);
        const placeholders = chunk.map(() => '?').join(', ');
        const { results } = await this.db
          .prepare(`SELECT id, platform, external_problem_id FROM practice_problems WHERE external_problem_id IN (${placeholders})`)
          .bind(...chunk)
          .all<{ id: string; platform: string; external_problem_id: string }>();
        for (const r of results) {
          if (syncedKeys.has(`${r.platform}:${r.external_problem_id}`.toLowerCase())) {
            matchedCandidateIds.add(r.id);
          }
        }
      }

      for (let i = 0; i < slugs.length; i += 60) {
        const chunk = slugs.slice(i, i + 60);
        const placeholders = chunk.map(() => '?').join(', ');
        const { results } = await this.db
          .prepare(`SELECT id, platform, slug FROM practice_problems WHERE LOWER(slug) IN (${placeholders})`)
          .bind(...chunk)
          .all<{ id: string; platform: string; slug: string | null }>();
        for (const r of results) {
          if (r.slug && syncedSlugs.has(`${r.platform}:${r.slug.toLowerCase()}`)) {
            matchedCandidateIds.add(r.id);
          }
        }
      }

      // Also check static PRACTICE_PROBLEMS for title matches (0 DB reads)
      for (const prob of PRACTICE_PROBLEMS) {
        if (syncedTitles.has(`${prob.platform}:${prob.title.toLowerCase()}`)) {
          matchedCandidateIds.add(prob.id);
        }
      }

      for (const id of matchedCandidateIds) {
        if (!revisionIds.has(id)) {
          solvedProblemIds.add(id);
        }
      }
    }

    // 3. Map solved problem IDs to their pattern_slugs
    const solvedByPattern = new Map<string, Set<string>>();
    const allSolvedIds = Array.from(solvedProblemIds);
    for (let i = 0; i < allSolvedIds.length; i += 60) {
      const chunk = allSolvedIds.slice(i, i + 60);
      const placeholders = chunk.map(() => '?').join(', ');
      const { results } = await this.db
        .prepare(
          `SELECT pp.id, COALESCE(pm.pattern_slug, pp.pattern_slug) as pattern_slug
           FROM practice_problems pp
           LEFT JOIN problem_patterns pm ON pm.problem_id = pp.id
           WHERE pp.id IN (${placeholders})`
        )
        .bind(...chunk)
        .all<{ id: string; pattern_slug: string }>();
      for (const r of results) {
        if (!solvedByPattern.has(r.pattern_slug)) solvedByPattern.set(r.pattern_slug, new Set());
        solvedByPattern.get(r.pattern_slug)!.add(r.id);
      }
    }

    const patterns = PRACTICE_PATTERNS.map(pat => {
      const agg = cachedPatternCatalogStats!.byPattern.get(pat.slug);
      const totalCount = agg?.total_count || 0;
      const solvedCount = solvedByPattern.get(pat.slug)?.size || 0;
      return {
        ...pat,
        solvedCount,
        totalCount,
        beginnerCount: agg?.beginner_count || 0,
        intermediateCount: agg?.intermediate_count || 0,
        advancedCount: agg?.advanced_count || 0,
        completionPercentage: totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0
      };
    });

    const totalIndexedUniqueProblems = cachedPatternCatalogStats!.totalUnique;
    const totalVerifiedSolved = solvedProblemIds.size;

    return {
      summary: {
        totalIndexedUniqueProblems,
        totalVerifiedSolved,
        totalUnsolved: Math.max(0, totalIndexedUniqueProblems - totalVerifiedSolved),
        totalPatterns: patterns.length
      },
      patterns
    };
  }

  async getPatternProblems(
    userId: string,
    patternSlug: string,
    filters: {
      platform?: string;
      difficulty?: string;
      status?: string;
      search?: string;
      sort?: 'title' | 'difficulty' | 'platform';
      page?: number;
      limit?: number;
    }
  ) {
    await this.ensureCatalogSeeded();

    // Drive from indexed UNION of practice_problems(pattern_slug) and problem_patterns(pattern_slug)
    // to avoid scanning all of practice_problems while preserving 1 row per problem.
    const conditions: string[] = [
      `pp.id IN (
        SELECT id FROM practice_problems WHERE pattern_slug = ?
        UNION
        SELECT problem_id FROM problem_patterns WHERE pattern_slug = ?
      )`
    ];
    const params: any[] = [patternSlug, patternSlug];

    if (filters.platform && filters.platform !== 'all') {
      conditions.push('pp.platform = ?');
      params.push(filters.platform);
    }
    if (filters.difficulty && filters.difficulty !== 'all') {
      conditions.push('LOWER(pp.difficulty) = LOWER(?)');
      params.push(filters.difficulty);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      conditions.push("(LOWER(pp.title) LIKE ? OR LOWER(pp.topic) LIKE ? OR LOWER(COALESCE(pp.topic_tags, '')) LIKE ?)");
      params.push(q, q, q);
    }

    const syncedExistsSql = `EXISTS (
      SELECT 1 FROM user_problems up
      JOIN problems p ON up.problem_id = p.id
      WHERE up.user_id = ? AND p.platform = pp.platform
        AND (p.external_problem_id = pp.external_problem_id OR LOWER(p.slug) = LOWER(pp.slug) OR LOWER(p.title) = LOWER(pp.title))
    )`;

    const needsProgressInCount = Boolean(filters.status && filters.status !== 'all');
    if (needsProgressInCount) {
      if (filters.status === 'solved') {
        conditions.push(`(upp.status = 'solved' OR ${syncedExistsSql})`);
        params.push(userId);
      } else if (filters.status === 'unsolved') {
        conditions.push(`(upp.status IS NULL OR upp.status = 'unsolved') AND NOT ${syncedExistsSql}`);
        params.push(userId);
      } else if (filters.status === 'attempted') {
        conditions.push("upp.status = 'attempted'");
      } else if (filters.status === 'revision') {
        conditions.push("upp.status = 'revision'");
      }
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const orderBy =
      filters.sort === 'title'
        ? 'pp.title ASC'
        : filters.sort === 'platform'
          ? 'pp.platform ASC, pp.title ASC'
          : "CASE pp.difficulty WHEN 'Easy' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END ASC, pp.title ASC";

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));
    const offset = (page - 1) * limit;

    // user_practice_progress has UNIQUE(user_id, problem_id), so COUNT(*) is exact without DISTINCT.
    const countSql = needsProgressInCount
      ? `SELECT COUNT(*) as total
         FROM practice_problems pp
         LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?
         ${whereClause}`
      : `SELECT COUNT(*) as total
         FROM practice_problems pp
         ${whereClause}`;

    const countBindParams = needsProgressInCount ? [userId, ...params] : params;

    const [countRow, { results: rows }] = await Promise.all([
      this.db.prepare(countSql).bind(...countBindParams).first<{ total: number }>(),
      this.db
        .prepare(
          `SELECT pp.id, pp.canonical_key, pp.platform, pp.external_problem_id, pp.title, pp.slug,
                  pp.url, pp.difficulty, pp.topic, pp.pattern_slug, pp.company_tags, pp.source_attribution,
                  upp.status as manual_status,
                  upp.solved_at as manual_solved_at,
                  upp.last_practiced_at as manual_last_practiced_at,
                  CASE WHEN ${syncedExistsSql} THEN 1 ELSE 0 END as is_synced_solved
           FROM practice_problems pp
           LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?
           ${whereClause}
           ORDER BY ${orderBy}
           LIMIT ? OFFSET ?`
        )
        .bind(userId, userId, ...params, limit, offset)
        .all<any>()
    ]);

    const total = countRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const items: EnrichedPracticeProblem[] = rows.map(r => {
      let companyTags: string[] = [];
      try {
        companyTags = r.company_tags ? JSON.parse(r.company_tags) : [];
      } catch {}
      const isSynced = Boolean(r.is_synced_solved);
      let status: PracticeStatus = (r.manual_status as PracticeStatus) || 'unsolved';
      let progress_source: 'synced' | 'manual' | 'none' = r.manual_status ? 'manual' : 'none';
      if (isSynced) {
        if (status !== 'revision') status = 'solved';
        progress_source = 'synced';
      }
      return {
        id: r.id,
        canonical_key: r.canonical_key,
        platform: r.platform,
        external_problem_id: r.external_problem_id,
        title: r.title,
        slug: r.slug || '',
        url: r.url,
        difficulty: r.difficulty,
        topic: r.topic,
        pattern_slug: r.pattern_slug,
        company_tags: companyTags,
        source_attribution: r.source_attribution || '',
        status,
        progress_source,
        solved_at: r.manual_solved_at || null,
        last_practiced_at: r.manual_last_practiced_at || null
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages }
    };
  }

  private async backfillCompanyMappings(): Promise<void> {
    if (companyMappingsBackfilledInIsolate) return;

    const { results: unmapped } = await this.db
      .prepare(
        `SELECT id, company_tags, source_attribution
         FROM practice_problems
         WHERE company_tags IS NOT NULL AND company_tags != '[]' AND company_tags != ''
           AND NOT EXISTS (SELECT 1 FROM problem_companies pc WHERE pc.problem_id = practice_problems.id)
         LIMIT 500`
      )
      .all<{ id: string; company_tags: string; source_attribution: string | null }>();

    if (!unmapped || unmapped.length === 0) {
      companyMappingsBackfilledInIsolate = true;
      return;
    }

    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [];
    for (const row of unmapped) {
      let tags: string[] = [];
      try {
        tags = JSON.parse(row.company_tags);
      } catch {}
      const isGfg = (row.source_attribution || '').toLowerCase().includes('geeksforgeeks');
      const classification = isGfg ? 'frequently_reported' : 'recommended';
      const confidence = isGfg ? 'medium' : 'curated';
      for (const tag of tags) {
        if (tag && tag.trim()) {
          const mapped = mapCompanyTag(tag);
          stmts.push(
            this.db
              .prepare(
                `INSERT OR IGNORE INTO problem_companies (id, problem_id, company_slug, company_name, classification, confidence, source_attribution, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .bind(`pc_${row.id}_${mapped.slug}`, row.id, mapped.slug, mapped.name, classification, confidence, row.source_attribution || 'Platform Tag', now)
          );
        }
      }
    }
    for (let i = 0; i < stmts.length; i += 80) {
      await this.db.batch(stmts.slice(i, i + 80));
    }
    if (unmapped.length < 500) {
      companyMappingsBackfilledInIsolate = true;
    }
  }

  private getInterviewCollectionWhere(col: { slug: string; category: string }): { sql: string; params: any[] } {
    if (col.slug === 'general-coding-interview') {
      return { sql: '1 = 1', params: [] };
    }
    if (col.slug === 'frequently-practiced-interview') {
      return {
        sql: 'pp.id IN (SELECT problem_id FROM problem_companies)',
        params: []
      };
    }
    if (col.slug === 'service-based-companies') {
      return {
        sql: `pp.id IN (
          SELECT problem_id FROM problem_companies
          WHERE company_slug IN ('tcs-nqt', 'infosys', 'accenture', 'cognizant', 'wipro', 'capgemini', 'hcl', 'tech-mahindra')
        )`,
        params: []
      };
    }
    if (col.slug === 'product-based-companies') {
      return {
        sql: `pp.id IN (
          SELECT problem_id FROM problem_companies
          WHERE company_slug IN ('amazon-sde', 'google', 'microsoft', 'adobe', 'oracle', 'walmart', 'atlassian', 'flipkart', 'uber', 'salesforce', 'zoho')
        )`,
        params: []
      };
    }
    if (col.slug === 'startup-interviews') {
      return {
        sql: `pp.id IN (
          SELECT problem_id FROM problem_companies
          WHERE company_slug IN ('flipkart', 'uber', 'atlassian', 'zoho', 'startup')
        )`,
        params: []
      };
    }
    return {
      sql: 'pc.company_slug = ?',
      params: [col.slug]
    };
  }

  async getCollections(userId: string, collectionType: 'problem_set' | 'interview') {
    await this.ensureCatalogSeeded();
    if (collectionType === 'interview') {
      await this.backfillCompanyMappings();
    }

    if (collectionType === 'problem_set') {
      const [
        { results: manualSolvedRows },
        { results: syncedRows },
        { results: pcpRows },
        { results: platAggRows },
        { results: syncStates },
        { results: platSolvedRows }
      ] = await Promise.all([
        this.db
          .prepare(`SELECT problem_id FROM user_practice_progress WHERE user_id = ? AND status = 'solved'`)
          .bind(userId)
          .all<{ problem_id: string }>(),
        this.db
          .prepare(
            `SELECT p.platform, p.external_problem_id, p.slug, p.title
             FROM user_problems up JOIN problems p ON up.problem_id = p.id
             WHERE up.user_id = ?`
          )
          .bind(userId)
          .all<{ platform: string; external_problem_id: string; slug: string | null; title: string }>(),
        this.db
          .prepare(
            `SELECT pcp.collection_id, pp.id, pp.canonical_key, pp.title, pp.difficulty
             FROM practice_collection_problems pcp
             JOIN practice_problems pp ON pp.id = pcp.problem_id`
          )
          .all<{ collection_id: string; id: string; canonical_key: string; title: string; difficulty: string }>(),
        this.db
          .prepare(
            `SELECT platform, difficulty, COUNT(*) as cnt
             FROM practice_problems
             WHERE platform IN ('codeforces', 'codechef', 'geeksforgeeks')
             GROUP BY platform, difficulty`
          )
          .all<{ platform: string; difficulty: string; cnt: number }>(),
        this.db
          .prepare(`SELECT platform, status, total_reported_by_platform, failed_pages, last_synced_at FROM catalog_sync_state`)
          .all<{ platform: string; status: string; total_reported_by_platform: number | null; failed_pages: number | null; last_synced_at: string | null }>(),
        this.db
          .prepare(
            `SELECT pp.platform, pp.external_problem_id
             FROM user_practice_progress upp
             JOIN practice_problems pp ON pp.id = upp.problem_id
             WHERE upp.user_id = ? AND upp.status = 'solved'
               AND pp.platform IN ('codeforces', 'codechef', 'geeksforgeeks')`
          )
          .bind(userId)
          .all<{ platform: string; external_problem_id: string | null }>()
      ]);
      const syncMap = new Map(syncStates.map(s => [s.platform, s]));
      const platSolvedSets = new Map<string, Set<string>>();
      for (const r of platSolvedRows) {
        if (!platSolvedSets.has(r.platform)) platSolvedSets.set(r.platform, new Set());
        if (r.external_problem_id) platSolvedSets.get(r.platform)!.add(r.external_problem_id);
      }
      for (const sr of syncedRows) {
        if (sr.platform === 'codeforces' || sr.platform === 'codechef' || sr.platform === 'geeksforgeeks') {
          if (!platSolvedSets.has(sr.platform)) platSolvedSets.set(sr.platform, new Set());
          platSolvedSets.get(sr.platform)!.add(sr.external_problem_id);
        }
      }
      const platSolvedMap = new Map<string, number>();
      for (const [plat, set] of platSolvedSets.entries()) {
        platSolvedMap.set(plat, set.size);
      }

      const userManualSolved = new Set(manualSolvedRows.map(r => r.problem_id));
      const userSyncedKeys = new Set<string>();
      const userSyncedTitles = new Set<string>();
      for (const sr of syncedRows) {
        userSyncedKeys.add(`${sr.platform}:${sr.external_problem_id}`.toLowerCase());
        if (sr.slug) userSyncedKeys.add(`${sr.platform}:${sr.slug}`.toLowerCase());
        if (sr.title) userSyncedTitles.add(normalizeKey(sr.title));
      }
      const isSolvedRow = (r: { id: string; canonical_key: string; title: string }) =>
        userManualSolved.has(r.id) ||
        userSyncedKeys.has(r.canonical_key.toLowerCase()) ||
        userSyncedTitles.has(normalizeKey(r.title));

      const byCol = new Map<string, { total: number; solved: number; easy: number; medium: number; hard: number }>();
      for (const r of pcpRows) {
        let entry = byCol.get(r.collection_id);
        if (!entry) {
          entry = { total: 0, solved: 0, easy: 0, medium: 0, hard: 0 };
          byCol.set(r.collection_id, entry);
        }
        entry.total++;
        if (isSolvedRow(r)) entry.solved++;
        if (r.difficulty === 'Easy') entry.easy++;
        else if (r.difficulty === 'Hard') entry.hard++;
        else entry.medium++;
      }

      const platCounts = (plat: string) => {
        const rows = platAggRows.filter(r => r.platform === plat);
        const easy = rows.find(r => r.difficulty === 'Easy')?.cnt || 0;
        const medium = rows.find(r => r.difficulty === 'Medium')?.cnt || 0;
        const hard = rows.find(r => r.difficulty === 'Hard')?.cnt || 0;
        return { total: easy + medium + hard, easy, medium, hard };
      };

      const dynamicSlugToPlat: Record<string, string> = {
        'codeforces-practice': 'codeforces',
        'codechef-practice': 'codechef',
        'gfg-must-do': 'geeksforgeeks'
      };

      return PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'problem_set')
        .sort((a, b) => a.display_order - b.display_order)
        .map(col => {
          const dynPlat = dynamicSlugToPlat[col.slug];
          if (dynPlat) {
            const pc = platCounts(dynPlat);
            const st = syncMap.get(dynPlat);
            const reportedTotal = st?.total_reported_by_platform ?? null;
            const verifiedSourceCount =
              reportedTotal !== null && reportedTotal >= pc.total
                ? reportedTotal
                : reportedTotal;
            const missingCount =
              verifiedSourceCount !== null ? Math.max(0, verifiedSourceCount - pc.total) : null;
            const solvedCount = platSolvedMap.get(dynPlat) || 0;
            const failedPages = st?.failed_pages ?? 0;

            let coverageStatus: 'complete' | 'partial' | 'syncing' | 'failed' | 'unverified';
            let coverageReason: string;

            if (st?.status === 'syncing') {
              coverageStatus = 'syncing';
              coverageReason = `Synchronization with ${col.source_name} is currently running (${pc.total} indexed so far).`;
            } else if (st?.status === 'failed') {
              coverageStatus = 'failed';
              coverageReason = `Last synchronization with ${col.source_name} failed (${failedPages} failed pages).`;
            } else if (verifiedSourceCount === null) {
              coverageStatus = 'unverified';
              coverageReason = `${pc.total} problems indexed from ${col.source_name}; no verified expected platform total is available.`;
            } else if (st?.status === 'completed' && failedPages === 0 && pc.total >= verifiedSourceCount) {
              coverageStatus = 'complete';
              coverageReason = `All ${verifiedSourceCount} verified expected problems from ${col.source_name} have been indexed with 0 failed pages.`;
            } else {
              coverageStatus = 'partial';
              coverageReason =
                failedPages > 0
                  ? `${pc.total} of ${verifiedSourceCount} expected problems indexed; ${failedPages} page(s) failed during sync.`
                  : `${pc.total} of ${verifiedSourceCount} expected problems indexed (${missingCount ?? 0} missing).`;
            }

            return {
              id: col.id,
              slug: col.slug,
              title: col.title,
              collection_type: col.collection_type,
              category: col.category,
              description: col.description,
              duration_days: col.duration_days ?? null,
              source_name: col.source_name,
              source_url: col.source_url,
              coverage_note: col.coverage_note,
              solvedCount,
              totalCount: pc.total,
              unsolvedCount: Math.max(0, pc.total - solvedCount),
              completionPercentage: pc.total > 0 ? Math.round((solvedCount / pc.total) * 100) : 0,
              verifiedSourceCount,
              missingCount,
              coverageStatus,
              coverageReason,
              lastSyncedAt: st?.last_synced_at || null,
              difficultyBreakdown: { easy: pc.easy, medium: pc.medium, hard: pc.hard },
              problems: []
            };
          }
          const st = byCol.get(col.id) || { total: 0, solved: 0, easy: 0, medium: 0, hard: 0 };
          const verifiedSourceCount = col.verified_source_count ?? null;
          const missingCount = verifiedSourceCount !== null ? Math.max(0, verifiedSourceCount - st.total) : null;

          let coverageStatus: 'complete' | 'partial' | 'syncing' | 'failed' | 'unverified';
          let coverageReason: string;
          if (verifiedSourceCount === null) {
            coverageStatus = 'unverified';
            coverageReason = `${st.total} problems indexed; no verified expected source count is available for this collection.`;
          } else if (st.total >= verifiedSourceCount) {
            coverageStatus = 'complete';
            coverageReason = `All ${verifiedSourceCount} verified expected problems from ${col.source_name} have been indexed.`;
          } else {
            coverageStatus = 'partial';
            coverageReason = `${st.total} of ${verifiedSourceCount} verified expected problems from ${col.source_name} are indexed (${missingCount} missing).`;
          }

          return {
            id: col.id,
            slug: col.slug,
            title: col.title,
            collection_type: col.collection_type,
            category: col.category,
            description: col.description,
            duration_days: col.duration_days ?? null,
            source_name: col.source_name,
            source_url: col.source_url,
            coverage_note: col.coverage_note,
            solvedCount: st.solved,
            totalCount: st.total,
            unsolvedCount: Math.max(0, st.total - st.solved),
            completionPercentage: st.total > 0 ? Math.round((st.solved / st.total) * 100) : 0,
            verifiedSourceCount,
            missingCount,
            coverageStatus,
            coverageReason,
            lastSyncedAt: null,
            difficultyBreakdown: { easy: st.easy, medium: st.medium, hard: st.hard },
            problems: []
          };
        });
    }

    const [
      { results: manualSolvedRows },
      { results: syncedRows },
      { results: pcRows },
      { results: genRows }
    ] = await Promise.all([
      this.db
        .prepare(`SELECT problem_id FROM user_practice_progress WHERE user_id = ? AND status = 'solved'`)
        .bind(userId)
        .all<{ problem_id: string }>(),
      this.db
        .prepare(
          `SELECT p.platform, p.external_problem_id, p.slug, p.title
           FROM user_problems up
           JOIN problems p ON up.problem_id = p.id
           WHERE up.user_id = ?`
        )
        .bind(userId)
        .all<{ platform: string; external_problem_id: string; slug: string | null; title: string }>(),
      this.db
        .prepare(
          `SELECT pc.company_slug, pc.classification, pp.id, pp.canonical_key, pp.title, pp.difficulty
           FROM problem_companies pc
           JOIN practice_problems pp ON pp.id = pc.problem_id`
        )
        .all<{
          company_slug: string;
          classification: string;
          id: string;
          canonical_key: string;
          title: string;
          difficulty: string;
        }>(),
      this.db
        .prepare(`SELECT difficulty, COUNT(*) as cnt FROM practice_problems GROUP BY difficulty`)
        .all<{ difficulty: string; cnt: number }>()
    ]);

    const userManualSolved = new Set(manualSolvedRows.map(r => r.problem_id));
    const userSyncedKeys = new Set<string>();
    const userSyncedTitles = new Set<string>();
    for (const sr of syncedRows) {
      userSyncedKeys.add(`${sr.platform}:${sr.external_problem_id}`.toLowerCase());
      if (sr.slug) userSyncedKeys.add(`${sr.platform}:${sr.slug}`.toLowerCase());
      if (sr.title) userSyncedTitles.add(normalizeKey(sr.title));
    }

    const isSolvedRow = (r: { id: string; canonical_key: string; title: string }) =>
      userManualSolved.has(r.id) ||
      userSyncedKeys.has(r.canonical_key.toLowerCase()) ||
      userSyncedTitles.has(normalizeKey(r.title));

    const SERVICE_SLUGS = new Set(['tcs-nqt', 'infosys', 'accenture', 'cognizant', 'wipro', 'capgemini', 'hcl', 'tech-mahindra']);
    const PRODUCT_SLUGS = new Set(['amazon-sde', 'google', 'microsoft', 'adobe', 'oracle', 'walmart', 'atlassian', 'flipkart', 'uber', 'salesforce', 'zoho']);
    const STARTUP_SLUGS = new Set(['flipkart', 'uber', 'atlassian', 'zoho', 'startup']);

    type Agg = {
      ids: Set<string>;
      solvedIds: Set<string>;
      easy: number;
      medium: number;
      hard: number;
      verified: number;
      reported: number;
      recommended: number;
    };
    const makeAgg = (): Agg => ({
      ids: new Set(),
      solvedIds: new Set(),
      easy: 0,
      medium: 0,
      hard: 0,
      verified: 0,
      reported: 0,
      recommended: 0
    });
    const aggBySlug = new Map<string, Agg>();
    const addToAgg = (slug: string, r: (typeof pcRows)[number], solved: boolean) => {
      let a = aggBySlug.get(slug);
      if (!a) {
        a = makeAgg();
        aggBySlug.set(slug, a);
      }
      if (a.ids.has(r.id)) return;
      a.ids.add(r.id);
      if (solved) a.solvedIds.add(r.id);
      if (r.difficulty === 'Easy') a.easy++;
      else if (r.difficulty === 'Hard') a.hard++;
      else a.medium++;
      if (r.classification === 'verified') a.verified++;
      else if (r.classification === 'frequently_reported') a.reported++;
      else a.recommended++;
    };

    for (const r of pcRows) {
      const solved = isSolvedRow(r);
      addToAgg(r.company_slug, r, solved);
      addToAgg('frequently-practiced-interview', r, solved);
      if (SERVICE_SLUGS.has(r.company_slug)) addToAgg('service-based-companies', r, solved);
      if (PRODUCT_SLUGS.has(r.company_slug)) addToAgg('product-based-companies', r, solved);
      if (STARTUP_SLUGS.has(r.company_slug)) addToAgg('startup-interviews', r, solved);
    }

    const genEasy = genRows.find(g => g.difficulty === 'Easy')?.cnt || 0;
    const genMed = genRows.find(g => g.difficulty === 'Medium')?.cnt || 0;
    const genHard = genRows.find(g => g.difficulty === 'Hard')?.cnt || 0;
    const genTotal = genEasy + genMed + genHard;

    const interviewCols = PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'interview').sort(
      (a, b) => a.display_order - b.display_order
    );

    return interviewCols.map(col => {
      if (col.slug === 'general-coding-interview') {
        const solvedCount = userManualSolved.size;
        return {
          id: col.id,
          slug: col.slug,
          title: col.title,
          collection_type: col.collection_type,
          category: col.category,
          description: col.description,
          duration_days: col.duration_days ?? null,
          source_name: col.source_name,
          source_url: col.source_url,
          coverage_note: col.coverage_note,
          solvedCount,
          totalCount: genTotal,
          unsolvedCount: Math.max(0, genTotal - solvedCount),
          completionPercentage: genTotal > 0 ? Math.round((solvedCount / genTotal) * 100) : 0,
          difficultyBreakdown: { easy: genEasy, medium: genMed, hard: genHard },
          classificationBreakdown: { verified: 0, frequently_reported: 0, recommended: 0, general_dsa: genTotal },
          problems: []
        };
      }

      const a = aggBySlug.get(col.slug) || makeAgg();
      const totalCount = a.ids.size;
      const solvedCount = a.solvedIds.size;

      return {
        id: col.id,
        slug: col.slug,
        title: col.title,
        collection_type: col.collection_type,
        category: col.category,
        description: col.description,
        duration_days: col.duration_days ?? null,
        source_name: col.source_name,
        source_url: col.source_url,
        coverage_note: col.coverage_note,
        solvedCount,
        totalCount,
        unsolvedCount: Math.max(0, totalCount - solvedCount),
        completionPercentage: totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0,
        difficultyBreakdown: { easy: a.easy, medium: a.medium, hard: a.hard },
        classificationBreakdown: {
          verified: a.verified,
          frequently_reported: a.reported,
          recommended: a.recommended,
          general_dsa: Math.max(0, totalCount - a.verified - a.reported - a.recommended)
        },
        problems: []
      };
    });
  }

  async getCollectionProblems(
    userId: string,
    collectionSlug: string,
    filters: {
      platform?: string;
      difficulty?: string;
      topic?: string;
      pattern?: string;
      status?: string;
      classification?: string;
      search?: string;
      sort?: 'classification' | 'difficulty' | 'title' | 'platform';
      page?: number;
      limit?: number;
    }
  ) {
    await this.ensureCatalogSeeded();
    const col = PRACTICE_COLLECTIONS.find(c => c.slug === collectionSlug || c.id === collectionSlug);
    if (!col) {
      throw new Error('Collection not found');
    }

    const conditions: string[] = [];
    const params: any[] = [];
    let joinSql = 'LEFT JOIN problem_companies pc ON 1 = 0';
    const joinParams: any[] = [];
    let pcpJoinSql = 'LEFT JOIN practice_collection_problems pcp ON 1 = 0';
    const pcpParams: any[] = [];

    const dynamicSlugToPlat: Record<string, string> = {
      'codeforces-practice': 'codeforces',
      'codechef-practice': 'codechef',
      'gfg-must-do': 'geeksforgeeks'
    };

    if (col.collection_type === 'problem_set') {
      if (dynamicSlugToPlat[col.slug]) {
        conditions.push('pp.platform = ?');
        params.push(dynamicSlugToPlat[col.slug]);
      } else {
        pcpJoinSql = 'INNER JOIN practice_collection_problems pcp ON pcp.problem_id = pp.id AND pcp.collection_id = ?';
        pcpParams.push(col.id);
      }
    } else {
      const scope = this.getInterviewCollectionWhere(col);
      conditions.push(scope.sql);
      params.push(...scope.params);
      if (
        col.slug !== 'service-based-companies' &&
        col.slug !== 'product-based-companies' &&
        col.slug !== 'startup-interviews' &&
        col.slug !== 'frequently-practiced-interview' &&
        col.slug !== 'general-coding-interview'
      ) {
        joinSql = 'LEFT JOIN problem_companies pc ON pc.problem_id = pp.id AND pc.company_slug = ?';
        joinParams.push(col.slug);
      }
    }

    if (filters.platform && filters.platform !== 'all') {
      conditions.push('pp.platform = ?');
      params.push(filters.platform);
    }
    if (filters.difficulty && filters.difficulty !== 'all') {
      conditions.push('LOWER(pp.difficulty) = LOWER(?)');
      params.push(filters.difficulty);
    }
    if (filters.topic && filters.topic !== 'all') {
      conditions.push("(LOWER(pp.topic) = LOWER(?) OR LOWER(COALESCE(pp.topic_tags, '')) LIKE LOWER(?))");
      params.push(filters.topic, `%"${filters.topic}"%`);
    }
    if (filters.pattern && filters.pattern !== 'all') {
      conditions.push("(pp.pattern_slug = ? OR COALESCE(pp.pattern_slugs, '') LIKE ?)");
      params.push(filters.pattern, `%"${filters.pattern}"%`);
    }
    if (filters.classification && filters.classification !== 'all') {
      if (filters.classification === 'general_dsa') {
        conditions.push('pc.classification IS NULL');
      } else {
        conditions.push('pc.classification = ?');
        params.push(filters.classification);
      }
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      conditions.push("(LOWER(pp.title) LIKE ? OR LOWER(pp.topic) LIKE ? OR LOWER(COALESCE(pp.topic_tags, '')) LIKE ?)");
      params.push(q, q, q);
    }

    const syncedExistsSql = `EXISTS (
      SELECT 1 FROM user_problems up
      JOIN problems p ON up.problem_id = p.id
      WHERE up.user_id = ? AND p.platform = pp.platform
        AND (p.external_problem_id = pp.external_problem_id OR LOWER(p.slug) = LOWER(pp.slug) OR LOWER(p.title) = LOWER(pp.title))
    )`;

    const needsProgressInCount = Boolean(filters.status && filters.status !== 'all');
    if (needsProgressInCount) {
      if (filters.status === 'solved') {
        conditions.push(`(upp.status = 'solved' OR ${syncedExistsSql})`);
        params.push(userId);
      } else if (filters.status === 'unsolved') {
        conditions.push(`(upp.status IS NULL OR upp.status = 'unsolved') AND NOT ${syncedExistsSql}`);
        params.push(userId);
      } else if (filters.status === 'attempted') {
        conditions.push("upp.status = 'attempted'");
      } else if (filters.status === 'revision') {
        conditions.push("upp.status = 'revision'");
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const defaultColOrder =
      col.collection_type === 'problem_set' && !dynamicSlugToPlat[col.slug]
        ? 'COALESCE(pcp.step_number, 999) ASC, COALESCE(pcp.order_index, 9999) ASC, pp.title ASC'
        : "CASE COALESCE(pc.classification, 'general_dsa') WHEN 'verified' THEN 1 WHEN 'frequently_reported' THEN 2 WHEN 'recommended' THEN 3 ELSE 4 END ASC, CASE pp.difficulty WHEN 'Easy' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END ASC, pp.title ASC";

    const orderBy =
      filters.sort === 'title'
        ? 'pp.title ASC'
        : filters.sort === 'platform'
          ? 'pp.platform ASC, pp.title ASC'
          : filters.sort === 'difficulty'
            ? "CASE pp.difficulty WHEN 'Easy' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END ASC, pp.title ASC"
            : defaultColOrder;

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));
    const offset = (page - 1) * limit;

    // pcp (UNIQUE(collection_id, problem_id)), pc (UNIQUE(problem_id, company_slug)), and upp (UNIQUE(user_id, problem_id))
    // each match at most 1 row per practice_problems row, so COUNT(*) and SELECT without DISTINCT are exact.
    const countUppJoin = needsProgressInCount
      ? 'LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?'
      : '';
    const countBindParams = needsProgressInCount
      ? [...pcpParams, ...joinParams, userId, ...params]
      : [...pcpParams, ...joinParams, ...params];

    const nowTs = Date.now();
    const needTopicsFetch = !cachedPracticeTopics || nowTs - cachedPracticeTopics.fetchedAt > CATALOG_CACHE_TTL_MS;

    const [countRow, { results: rows }, topicQueryRes] = await Promise.all([
      this.db
        .prepare(
          `SELECT COUNT(*) as total
           FROM practice_problems pp
           ${pcpJoinSql}
           ${joinSql}
           ${countUppJoin}
           ${whereClause}`
        )
        .bind(...countBindParams)
        .first<{ total: number }>(),
      this.db
        .prepare(
          `SELECT pp.id, pp.canonical_key, pp.platform, pp.external_problem_id, pp.title, pp.slug,
                  pp.url, pp.difficulty, pp.topic, pp.pattern_slug, pp.company_tags, pp.source_attribution,
                  pcp.section_name as section_name,
                  pcp.step_number as step_number,
                  pc.classification as company_classification,
                  pc.confidence as company_confidence,
                  pc.source_attribution as company_source,
                  upp.status as manual_status,
                  upp.solved_at as manual_solved_at,
                  upp.last_practiced_at as manual_last_practiced_at,
                  CASE WHEN ${syncedExistsSql} THEN 1 ELSE 0 END as is_synced_solved
           FROM practice_problems pp
           ${pcpJoinSql}
           ${joinSql}
           LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?
           ${whereClause}
           ORDER BY ${orderBy}
           LIMIT ? OFFSET ?`
        )
        .bind(userId, ...pcpParams, ...joinParams, userId, ...params, limit, offset)
        .all<any>(),
      needTopicsFetch
        ? this.db.prepare('SELECT name FROM practice_topics ORDER BY name ASC').all<{ name: string }>()
        : Promise.resolve(null)
    ]);

    if (topicQueryRes) {
      cachedPracticeTopics = {
        fetchedAt: nowTs,
        names: topicQueryRes.results.map(t => t.name)
      };
    }

    const total = countRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const items = rows.map(r => {
      let companyTags: string[] = [];
      try {
        companyTags = r.company_tags ? JSON.parse(r.company_tags) : [];
      } catch {}
      const isSynced = Boolean(r.is_synced_solved);
      let status: PracticeStatus = (r.manual_status as PracticeStatus) || 'unsolved';
      let progress_source: 'synced' | 'manual' | 'none' = r.manual_status ? 'manual' : 'none';
      if (isSynced) {
        if (status !== 'revision') status = 'solved';
        progress_source = 'synced';
      }
      return {
        id: r.id,
        canonical_key: r.canonical_key,
        platform: r.platform,
        external_problem_id: r.external_problem_id,
        title: r.title,
        slug: r.slug || '',
        url: r.url,
        difficulty: r.difficulty,
        topic: r.topic,
        pattern_slug: r.pattern_slug,
        company_tags: companyTags,
        source_attribution: r.source_attribution || '',
        company_classification: r.company_classification || 'general_dsa',
        company_confidence: r.company_confidence || 'curated',
        company_source: r.company_source || r.source_attribution || 'Indexed Catalog',
        section_name: r.section_name || null,
        step_number: r.step_number ?? null,
        status,
        progress_source,
        solved_at: r.manual_solved_at || null,
        last_practiced_at: r.manual_last_practiced_at || null
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages },
      facets: {
        topics: cachedPracticeTopics!.names,
        patterns: PRACTICE_PATTERNS.map(p => ({ slug: p.slug, name: p.name }))
      }
    };
  }

  async getProblems(
    userId: string,
    filters: {
      platform?: string;
      difficulty?: string;
      topic?: string;
      pattern?: string;
      company?: string;
      status?: string;
      collection?: string;
      search?: string;
      page?: number;
      limit?: number;
    }
  ) {
    await this.ensureCatalogSeeded();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.platform && filters.platform !== 'all') {
      conditions.push('pp.platform = ?');
      params.push(filters.platform);
    }
    if (filters.difficulty && filters.difficulty !== 'all') {
      conditions.push('LOWER(pp.difficulty) = LOWER(?)');
      params.push(filters.difficulty);
    }
    if (filters.topic && filters.topic !== 'all') {
      conditions.push("(LOWER(pp.topic) = LOWER(?) OR LOWER(COALESCE(pp.topic_tags, '')) LIKE LOWER(?))");
      params.push(filters.topic, `%"${filters.topic}"%`);
    }
    if (filters.pattern && filters.pattern !== 'all') {
      conditions.push("(pp.pattern_slug = ? OR COALESCE(pp.pattern_slugs, '') LIKE ?)");
      params.push(filters.pattern, `%"${filters.pattern}"%`);
    }
    if (filters.company && filters.company !== 'all') {
      conditions.push("LOWER(COALESCE(pp.company_tags, '')) LIKE LOWER(?)");
      params.push(`%"${filters.company}"%`);
    }
    if (filters.collection && filters.collection !== 'all') {
      const col = PRACTICE_COLLECTIONS.find(c => c.slug === filters.collection || c.id === filters.collection);
      if (col && col.problem_ids.length > 0) {
        const placeholders = col.problem_ids.map(() => '?').join(',');
        conditions.push(`pp.id IN (${placeholders})`);
        params.push(...col.problem_ids);
      } else {
        conditions.push('1 = 0');
      }
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      conditions.push(
        "(LOWER(pp.title) LIKE ? OR LOWER(pp.topic) LIKE ? OR LOWER(COALESCE(pp.topic_tags, '')) LIKE ? OR LOWER(pp.platform) LIKE ? OR LOWER(COALESCE(pp.company_tags, '')) LIKE ?)"
      );
      params.push(q, q, q, q, q);
    }

    const syncedExistsSql = `EXISTS (
      SELECT 1 FROM user_problems up
      JOIN problems p ON up.problem_id = p.id
      WHERE up.user_id = ? AND p.platform = pp.platform AND (p.external_problem_id = pp.external_problem_id OR LOWER(p.slug) = LOWER(pp.slug) OR LOWER(p.title) = LOWER(pp.title))
    )`;

    const needsProgressInCount = Boolean(filters.status && filters.status !== 'all');
    if (needsProgressInCount) {
      if (filters.status === 'solved') {
        conditions.push(`(upp.status = 'solved' OR ${syncedExistsSql})`);
        params.push(userId);
      } else if (filters.status === 'unsolved') {
        conditions.push(`(upp.status IS NULL OR upp.status = 'unsolved') AND NOT ${syncedExistsSql}`);
        params.push(userId);
      } else if (filters.status === 'attempted') {
        conditions.push("upp.status = 'attempted'");
      } else if (filters.status === 'revision') {
        conditions.push("upp.status = 'revision'");
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 25));
    const offset = (page - 1) * limit;

    const countSql = needsProgressInCount
      ? `SELECT COUNT(*) as total
         FROM practice_problems pp
         LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?
         ${whereClause}`
      : `SELECT COUNT(*) as total
         FROM practice_problems pp
         ${whereClause}`;
    const countBindParams = needsProgressInCount ? [userId, ...params] : params;

    const nowTs = Date.now();
    const needPlatformCounts = !cachedPlatformCounts || nowTs - cachedPlatformCounts.fetchedAt > CATALOG_CACHE_TTL_MS;
    const needTopicsFetch = !cachedPracticeTopics || nowTs - cachedPracticeTopics.fetchedAt > CATALOG_CACHE_TTL_MS;

    const [countRow, { results: rows }, platQueryRes, topicQueryRes] = await Promise.all([
      this.db.prepare(countSql).bind(...countBindParams).first<{ total: number }>(),
      this.db
        .prepare(
          `SELECT pp.id, pp.canonical_key, pp.platform, pp.external_problem_id, pp.title, pp.slug,
                  pp.url, pp.difficulty, pp.topic, pp.topic_tags, pp.pattern_slug, pp.company_tags, pp.source_attribution,
                  upp.status as manual_status,
                  upp.source as manual_source,
                  upp.solved_at as manual_solved_at,
                  upp.last_practiced_at as manual_last_practiced_at,
                  CASE WHEN ${syncedExistsSql} THEN 1 ELSE 0 END as is_synced_solved
           FROM practice_problems pp
           LEFT JOIN user_practice_progress upp ON upp.problem_id = pp.id AND upp.user_id = ?
           ${whereClause}
           ORDER BY pp.created_at DESC, pp.title ASC
           LIMIT ? OFFSET ?`
        )
        .bind(userId, userId, ...params, limit, offset)
        .all<any>(),
      needPlatformCounts
        ? this.db.prepare('SELECT platform as slug, COUNT(*) as count FROM practice_problems GROUP BY platform').all<{ slug: string; count: number }>()
        : Promise.resolve(null),
      needTopicsFetch
        ? this.db.prepare('SELECT name FROM practice_topics ORDER BY name ASC').all<{ name: string }>()
        : Promise.resolve(null)
    ]);

    if (platQueryRes) {
      cachedPlatformCounts = {
        fetchedAt: nowTs,
        counts: new Map(platQueryRes.results.map(p => [p.slug, p.count]))
      };
    }
    if (topicQueryRes) {
      cachedPracticeTopics = {
        fetchedAt: nowTs,
        names: topicQueryRes.results.map(t => t.name)
      };
    }

    const total = countRow?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const items: EnrichedPracticeProblem[] = rows.map(r => {
      let companyTags: string[] = [];
      try {
        companyTags = r.company_tags ? JSON.parse(r.company_tags) : [];
      } catch {}
      let topicTags: string[] = [];
      try {
        topicTags = r.topic_tags ? JSON.parse(r.topic_tags) : [r.topic];
      } catch {
        topicTags = [r.topic];
      }

      const isSynced = Boolean(r.is_synced_solved);
      let status: PracticeStatus = (r.manual_status as PracticeStatus) || 'unsolved';
      let progress_source: 'synced' | 'manual' | 'none' = r.manual_status ? 'manual' : 'none';
      if (isSynced) {
        if (status !== 'revision') status = 'solved';
        progress_source = 'synced';
      }

      return {
        id: r.id,
        canonical_key: r.canonical_key,
        platform: r.platform,
        external_problem_id: r.external_problem_id,
        title: r.title,
        slug: r.slug || '',
        url: r.url,
        difficulty: r.difficulty,
        topic: r.topic,
        topic_tags: topicTags,
        pattern_slug: r.pattern_slug,
        company_tags: companyTags,
        source_attribution: r.source_attribution || '',
        status,
        progress_source,
        solved_at: r.manual_solved_at || null,
        last_practiced_at: r.manual_last_practiced_at || null
      } as any;
    });

    const platCountMap = cachedPlatformCounts!.counts;
    const platforms = PRACTICE_PLATFORMS.map(pl => ({
      slug: pl.slug,
      name: pl.name,
      count: platCountMap.get(pl.slug) || 0
    }));
    const topics = cachedPracticeTopics!.names;
    const companies = Array.from(new Set(PRACTICE_PROBLEMS.flatMap(p => p.company_tags))).sort();

    return {
      items,
      pagination: { page, limit, total, totalPages },
      facets: {
        platforms,
        topics,
        companies,
        patterns: PRACTICE_PATTERNS.map(p => ({ slug: p.slug, name: p.name })),
        collections: PRACTICE_COLLECTIONS.map(c => ({ slug: c.slug, title: c.title, type: c.collection_type }))
      }
    };
  }

  async updateProblemProgress(
    userId: string,
    problemId: string,
    status: PracticeStatus,
    notes?: string
  ) {
    await this.ensureCatalogSeeded();
    const exists = await this.db
      .prepare('SELECT id FROM practice_problems WHERE id = ?')
      .bind(problemId)
      .first();
    if (!exists) {
      throw new Error('Problem not found in Practice Hub catalog');
    }

    const now = new Date().toISOString();
    const solvedAt = status === 'solved' ? now : null;

    await this.db
      .prepare(
        `INSERT INTO user_practice_progress (id, user_id, problem_id, status, source, notes, last_practiced_at, solved_at, updated_at)
         VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?)
         ON CONFLICT(user_id, problem_id) DO UPDATE SET
           status = excluded.status,
           source = 'manual',
           notes = COALESCE(excluded.notes, user_practice_progress.notes),
           last_practiced_at = excluded.last_practiced_at,
           solved_at = COALESCE(excluded.solved_at, user_practice_progress.solved_at),
           updated_at = excluded.updated_at`
      )
      .bind(crypto.randomUUID(), userId, problemId, status, notes ?? null, now, solvedAt, now)
      .run();

    return { problem_id: problemId, status, updated_at: now };
  }

  async getDashboardSummary(userId: string) {
    const [recData, patternsRes] = await Promise.all([
      this.getRecommendations(userId),
      this.getPatterns(userId)
    ]);

    const { summary, patterns } = patternsRes;
    const topRec = recData.recommendations[0] || null;
    const totalPatternSolved = summary.totalVerifiedSolved;
    const totalPatternProblems = summary.totalIndexedUniqueProblems;
    const interviewCount = PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'interview').length;
    const problemSetCount = PRACTICE_COLLECTIONS.filter(c => c.collection_type === 'problem_set').length;

    return {
      historyStatus: recData.historyStatus,
      smartRecommendation: topRec,
      patternsSummary: {
        totalPatterns: patterns.length,
        popularPatterns: patterns.slice(0, 3).map(p => ({
          slug: p.slug,
          name: p.name,
          solvedCount: p.solvedCount,
          totalCount: p.totalCount,
          completionPercentage: p.completionPercentage
        })),
        overallCompletionPercentage:
          totalPatternProblems > 0 ? Math.round((totalPatternSolved / totalPatternProblems) * 100) : 0
      },
      interviewSummary: {
        totalCollections: interviewCount,
        featuredCompanies: ['TCS NQT', 'Infosys', 'Amazon SDE', 'Google', 'Microsoft', 'Zoho']
      },
      problemSetsSummary: {
        totalSets: problemSetCount,
        plans: ['30-Day DSA', '60-Day Placement', '90-Day Interview']
      },
      allProblemsSummary: {
        totalProblems: totalPatternProblems,
        platformCount: PRACTICE_PLATFORMS.length
      }
    };
  }
}
