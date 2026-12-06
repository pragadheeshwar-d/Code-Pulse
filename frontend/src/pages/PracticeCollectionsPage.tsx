import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Briefcase, BookOpen, ExternalLink, Search, Info, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../services/api';
import { PracticeCollection, PracticeProblem, PracticeStatus } from '../types';
import { PracticeProblemRow } from '../components/PracticeProblemRow';
import { useToast } from '../components/Toast';

interface PracticeCollectionsPageProps {
  mode: 'interview' | 'problem_set';
}

const CLASSIFICATION_LABELS: Record<string, string> = {
  verified: 'Verified Company Question',
  frequently_reported: 'Frequently Reported',
  recommended: 'Recommended Prep',
  general_dsa: 'General DSA Practice'
};

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All',
  curated_sheet: 'Curated Sheets',
  roadmap: 'Roadmaps',
  platform_catalog: 'Platform Catalogs',
  competitive: 'Competitive',
  service: 'Service',
  product: 'Product',
  startup: 'Startup',
  general: 'General'
};

export const PracticeCollectionsPage: React.FC<PracticeCollectionsPageProps> = ({ mode }) => {
  const { error: toastError, success: toastSuccess } = useToast();
  const [collections, setCollections] = useState<PracticeCollection[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Paginated collection problems state
  const [items, setItems] = useState<PracticeProblem[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [facets, setFacets] = useState<{ topics: string[]; patterns: Array<{ slug: string; name: string }> }>({
    topics: [],
    patterns: []
  });

  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [patternFilter, setPatternFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [classificationFilter, setClassificationFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'classification' | 'difficulty' | 'title' | 'platform'>('classification');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState(true);
  const [problemsLoading, setProblemsLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadCollections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPracticeCollections(mode);
      setCollections(res);
      if (res.length > 0) {
        setSelectedSlug(prev => (prev && res.some(c => c.slug === prev) ? prev : res[0].slug));
      }
    } catch (err: any) {
      toastError('Failed to load collections', err.message);
    } finally {
      setLoading(false);
    }
  }, [mode, toastError]);

  useEffect(() => {
    setSelectedSlug('');
    setCategoryFilter('all');
    setPlatformFilter('all');
    setDifficultyFilter('all');
    setTopicFilter('all');
    setPatternFilter('all');
    setStatusFilter('all');
    setClassificationFilter('all');
    setSortBy('classification');
    setSearch('');
    setPage(1);
    loadCollections();
  }, [mode, loadCollections]);

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(collections.map(c => c.category)))],
    [collections]
  );

  const visibleCollections = useMemo(
    () =>
      categoryFilter === 'all'
        ? collections
        : collections.filter(c => c.category === categoryFilter),
    [collections, categoryFilter]
  );

  const activeCollection = useMemo(
    () => visibleCollections.find(c => c.slug === selectedSlug) || visibleCollections[0] || null,
    [visibleCollections, selectedSlug]
  );

  const loadCollectionProblems = useCallback(
    async (slug: string) => {
      setProblemsLoading(true);
      try {
        const res = await api.getPracticeCollectionProblems(slug, {
          platform: platformFilter,
          difficulty: difficultyFilter,
          topic: topicFilter,
          pattern: patternFilter,
          status: statusFilter,
          classification: classificationFilter,
          search,
          sort: sortBy,
          page,
          limit: 20
        });
        setItems(res.items);
        setPagination(res.pagination);
        if (res.facets) setFacets(res.facets);
      } catch (err: any) {
        toastError('Failed to load collection problems', err.message);
      } finally {
        setProblemsLoading(false);
      }
    },
    [
      platformFilter,
      difficultyFilter,
      topicFilter,
      patternFilter,
      statusFilter,
      classificationFilter,
      search,
      sortBy,
      page,
      toastError
    ]
  );

  useEffect(() => {
    if (activeCollection?.slug) {
      loadCollectionProblems(activeCollection.slug);
    }
  }, [activeCollection?.slug, loadCollectionProblems]);

  const handleSelectCollection = (slug: string) => {
    setSelectedSlug(slug);
    setPage(1);
  };

  const handleStatusChange = async (problemId: string, nextStatus: PracticeStatus) => {
    setUpdatingId(problemId);
    try {
      await api.updatePracticeProgress(problemId, nextStatus);
      toastSuccess('Progress updated', `Marked problem as ${nextStatus}.`);
      const res = await api.getPracticeCollections(mode);
      setCollections(res);
      if (activeCollection?.slug) {
        await loadCollectionProblems(activeCollection.slug);
      }
    } catch (err: any) {
      toastError('Update failed', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading && collections.length === 0) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
        <div className="h-72 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
      </div>
    );
  }

  const HeaderIcon = mode === 'interview' ? Briefcase : BookOpen;

  return (
    <div className="space-y-5">
      {/* Category Tabs */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HeaderIcon className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
              {mode === 'interview'
                ? `Interview Preparation Collections (${collections.length})`
                : `Structured Problem Sets & Plans (${collections.length})`}
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                  categoryFilter === cat
                    ? 'bg-[var(--surface-active)] text-[var(--accent)] border-[var(--accent)]/40 font-semibold'
                    : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]'
                }`}
              >
                {CATEGORY_LABELS[cat] || cat}
              </button>
            ))}
          </div>
        </div>

        {/* Collection Cards Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {visibleCollections.map(col => {
            const isActive = activeCollection?.slug === col.slug;
            return (
              <button
                key={col.id}
                onClick={() => handleSelectCollection(col.slug)}
                className={`p-3 rounded-lg border text-left transition flex flex-col justify-between gap-2 ${
                  isActive
                    ? 'bg-[var(--surface-active)] border-[var(--accent)]/60'
                    : 'bg-[var(--bg)] border-[var(--border-subtle)] hover:border-[var(--border)]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] truncate">{col.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {mode === 'problem_set' && col.coverageStatus && (
                        <span
                          title={col.coverageReason || col.coverage_note || undefined}
                          className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border cursor-help ${
                            col.coverageStatus === 'complete'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : col.coverageStatus === 'partial'
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : col.coverageStatus === 'syncing'
                                  ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                                  : col.coverageStatus === 'failed'
                                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                    : 'bg-zinc-500/10 text-zinc-400 border-zinc-500/30'
                          }`}
                        >
                          {col.coverageStatus.toUpperCase()}
                        </span>
                      )}
                      {col.duration_days && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-muted)] text-[var(--accent)]">
                          {col.duration_days}d
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] line-clamp-2">{col.description}</p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--muted)]">
                    <span>
                      {col.solvedCount}/{col.totalCount} solved
                      {col.verifiedSourceCount != null
                        ? ` · ${col.totalCount} / ${col.verifiedSourceCount} indexed`
                        : mode === 'problem_set'
                          ? ` · ${col.totalCount} indexed`
                          : ''}
                    </span>
                    <span className="text-[var(--accent)]">{col.completionPercentage}%</span>
                  </div>
                  <div className="w-full h-1 bg-[var(--surface)] rounded-full overflow-hidden border border-[var(--border)]">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-all"
                      style={{ width: `${Math.min(100, col.completionPercentage)}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Collection Details & Paginated Problems */}
      {activeCollection && (
        <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-base font-semibold text-[var(--text)]">{activeCollection.title}</h4>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)] uppercase">
                  {activeCollection.source_name}
                </span>
                {mode === 'problem_set' && activeCollection.coverageStatus && (
                  <span
                    title={activeCollection.coverageReason || activeCollection.coverage_note || undefined}
                    className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border cursor-help ${
                      activeCollection.coverageStatus === 'complete'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : activeCollection.coverageStatus === 'partial'
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          : activeCollection.coverageStatus === 'syncing'
                            ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                            : activeCollection.coverageStatus === 'failed'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              : 'bg-zinc-500/10 text-zinc-400 border-zinc-500/30'
                    }`}
                  >
                    {activeCollection.coverageStatus.toUpperCase()}
                  </span>
                )}
                {activeCollection.difficultyBreakdown && (
                  <span className="text-[10px] font-mono text-[var(--muted)]">
                    {activeCollection.difficultyBreakdown.easy}E · {activeCollection.difficultyBreakdown.medium}M ·{' '}
                    {activeCollection.difficultyBreakdown.hard}H
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--muted)]">{activeCollection.description}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--muted)] pt-0.5">
                <span>Indexed: <strong className="text-[var(--text)]">{activeCollection.totalCount}</strong></span>
                {activeCollection.verifiedSourceCount != null && (
                  <span>· Source Total: <strong className="text-[var(--text)]">{activeCollection.verifiedSourceCount}</strong></span>
                )}
                {activeCollection.missingCount != null && activeCollection.missingCount > 0 && (
                  <span className="text-[var(--warm)]">· Missing: <strong>{activeCollection.missingCount}</strong></span>
                )}
                {activeCollection.lastSyncedAt && (
                  <span>· Last Sync: {new Date(activeCollection.lastSyncedAt).toLocaleString()}</span>
                )}
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-[var(--muted)] pt-1">
                <Info className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                <span>{activeCollection.coverage_note}</span>
              </div>
            </div>

            {activeCollection.source_url && (
              <a
                href={activeCollection.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)]/40 text-xs font-medium text-[var(--text)] shrink-0 self-start"
              >
                <span>Source Reference</span>
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
              </a>
            )}
          </div>

          {/* Working Multi-Facet Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search problems..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <select
              aria-label="Filter by Platform"
              value={platformFilter}
              onChange={e => { setPlatformFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Platforms</option>
              <option value="leetcode">LeetCode</option>
              <option value="geeksforgeeks">GeeksforGeeks</option>
              <option value="codechef">CodeChef</option>
              <option value="codeforces">Codeforces</option>
              <option value="atcoder">AtCoder</option>
              <option value="hackerrank">HackerRank</option>
              <option value="hackerearth">HackerEarth</option>
            </select>

            <select
              aria-label="Filter by Difficulty"
              value={difficultyFilter}
              onChange={e => { setDifficultyFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Difficulties</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>

            <select
              aria-label="Filter by Status"
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Statuses</option>
              <option value="unsolved">Unsolved</option>
              <option value="solved">Solved</option>
              <option value="attempted">Attempted</option>
              <option value="revision">Revision</option>
            </select>

            <select
              aria-label="Filter by Topic"
              value={topicFilter}
              onChange={e => { setTopicFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Topics</option>
              {facets.topics.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by DSA Pattern"
              value={patternFilter}
              onChange={e => { setPatternFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All DSA Patterns</option>
              {facets.patterns.map(p => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>

            {mode === 'interview' && (
              <select
                aria-label="Filter by Classification"
                value={classificationFilter}
                onChange={e => { setClassificationFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="all">All Classifications</option>
                <option value="verified">Verified Company Question</option>
                <option value="frequently_reported">Frequently Reported</option>
                <option value="recommended">Recommended Prep</option>
                <option value="general_dsa">General DSA Practice</option>
              </select>
            )}

            <select
              aria-label="Sort Collection Problems"
              value={sortBy}
              onChange={e => { setSortBy(e.target.value as any); setPage(1); }}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="classification">Sort: Relevance / Source</option>
              <option value="difficulty">Sort: Difficulty</option>
              <option value="title">Sort: Title (A-Z)</option>
              <option value="platform">Sort: Platform</option>
            </select>
          </div>

          <div className="space-y-2">
            {problemsLoading && items.length === 0 ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-14 bg-[var(--bg)] rounded-lg" />
                <div className="h-14 bg-[var(--bg)] rounded-lg" />
              </div>
            ) : items.length > 0 ? (
              items.map(prob => (
                <PracticeProblemRow
                  key={prob.id}
                  problem={prob}
                  badgeLabel={
                    mode === 'interview' && prob.company_classification
                      ? CLASSIFICATION_LABELS[prob.company_classification] || prob.company_classification
                      : mode === 'problem_set' && prob.section_name
                        ? `${prob.step_number ? `Step ${prob.step_number} · ` : ''}${prob.section_name}`
                        : undefined
                  }
                  onStatusChange={handleStatusChange}
                  updatingId={updatingId}
                />
              ))
            ) : (
              <p className="text-xs text-[var(--muted)] py-6 text-center">
                No problems match your current filters in this collection.
              </p>
            )}
          </div>

          {/* Pagination Footer */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-xs">
              <span className="font-mono text-[var(--muted)]">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} matching problems)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40 hover:bg-[var(--surface-hover)] transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40 hover:bg-[var(--surface-hover)] transition"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
