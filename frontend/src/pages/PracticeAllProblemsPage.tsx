import React, { useEffect, useState, useCallback } from 'react';
import { Library, Search, ChevronLeft, ChevronRight, RotateCcw, RefreshCw, Database, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import { PracticeProblem, PracticeStatus, CatalogCoverageReport } from '../types';
import { PracticeProblemRow } from '../components/PracticeProblemRow';
import { useToast } from '../components/Toast';

export const PracticeAllProblemsPage: React.FC = () => {
  const { error: toastError, success: toastSuccess } = useToast();
  const [items, setItems] = useState<PracticeProblem[]>([]);
  const [coverage, setCoverage] = useState<CatalogCoverageReport | null>(null);
  const [syncingPlatform, setSyncingPlatform] = useState<string | null>(null);
  const [showCoverageDetails, setShowCoverageDetails] = useState<boolean>(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [facets, setFacets] = useState<{
    platforms: Array<{ slug: string; name: string; count: number }>;
    topics: string[];
    companies: string[];
    patterns: Array<{ slug: string; name: string }>;
    collections: Array<{ slug: string; title: string; type: string }>;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [platform, setPlatform] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [topic, setTopic] = useState('all');
  const [pattern, setPattern] = useState('all');
  const [company, setCompany] = useState('all');
  const [status, setStatus] = useState('all');
  const [collection, setCollection] = useState('all');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const loadProblems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPracticeProblems({
        platform,
        difficulty,
        topic,
        pattern,
        company,
        status,
        collection,
        search: debouncedSearch,
        page,
        limit: 20
      });
      setItems(res.items);
      setPagination(res.pagination);
      if (res.facets) setFacets(res.facets);
    } catch (err: any) {
      toastError('Failed to load problems', err.message);
    } finally {
      setLoading(false);
    }
  }, [platform, difficulty, topic, pattern, company, status, collection, debouncedSearch, page, toastError]);

  const loadCoverage = useCallback(async () => {
    try {
      const cov = await api.getPracticeCatalogCoverage();
      setCoverage(cov);
    } catch {}
  }, []);

  useEffect(() => {
    loadProblems();
  }, [loadProblems]);

  useEffect(() => {
    loadCoverage();
  }, [loadCoverage]);

  const handleCatalogSync = async (
    targetPlatform: 'all' | 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder',
    mode: 'full' | 'incremental' = 'full'
  ) => {
    setSyncingPlatform(targetPlatform);
    try {
      const res = await api.syncPracticeCatalog(targetPlatform, mode);
      if (res.coverage) setCoverage(res.coverage);
      toastSuccess('Catalog Sync Complete', `Updated problem library (${res.coverage?.totalUniqueProblems || 0} total indexed).`);
      await loadProblems();
    } catch (err: any) {
      toastError('Catalog sync failed', err.message);
      await loadCoverage();
    } finally {
      setSyncingPlatform(null);
    }
  };

  const handleStatusChange = async (problemId: string, nextStatus: PracticeStatus) => {
    setUpdatingId(problemId);
    try {
      await api.updatePracticeProgress(problemId, nextStatus);
      toastSuccess('Progress updated', `Marked problem as ${nextStatus}.`);
      await loadProblems();
    } catch (err: any) {
      toastError('Update failed', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setPlatform('all');
    setDifficulty('all');
    setTopic('all');
    setPattern('all');
    setCompany('all');
    setStatus('all');
    setCollection('all');
    setPage(1);
  };

  const hasActiveFilters =
    search !== '' ||
    platform !== 'all' ||
    difficulty !== 'all' ||
    topic !== 'all' ||
    pattern !== 'all' ||
    company !== 'all' ||
    status !== 'all' ||
    collection !== 'all';

  return (
    <div className="space-y-5">
      {/* Catalog Coverage & Synchronization Bar */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <Database className="w-4 h-4 text-[var(--accent)] mt-0.5 sm:mt-0 shrink-0" />
            <div>
              <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                Catalog Coverage · {coverage?.totalUniqueProblems ?? pagination.total} Unique Problems Indexed
              </h3>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                Sync complete accessible problem sets across LeetCode, CodeChef, GeeksforGeeks, Codeforces, and AtCoder.
                {coverage && (
                  <span className="ml-1.5 font-mono">
                    (Unmapped: {coverage.problemsWithoutPatternMappings ?? 0} · Duplicates: {coverage.duplicateRecords ?? 0})
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCoverageDetails(prev => !prev)}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--muted)] hover:text-[var(--text)] transition"
            >
              {showCoverageDetails ? 'Hide Details' : 'Platform Coverage'}
            </button>
            <button
              type="button"
              disabled={syncingPlatform !== null}
              onClick={() => handleCatalogSync('all', 'full')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[#0A0A0B] font-semibold text-xs hover:opacity-90 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingPlatform === 'all' ? 'animate-spin' : ''}`} />
              <span>{syncingPlatform === 'all' ? 'Syncing All...' : 'Sync Full Catalog'}</span>
            </button>
          </div>
        </div>

        {showCoverageDetails && coverage && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
            {coverage.platforms.map(pl => {
              const canSync = ['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder'].includes(pl.platform);
              return (
                <div
                  key={pl.platform}
                  className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] flex flex-col justify-between gap-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold capitalize text-[var(--text)]">{pl.platform}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                        pl.status === 'completed'
                          ? 'text-[var(--accent)] bg-[var(--accent-muted)] border-[var(--accent)]/30'
                          : pl.status === 'partial'
                            ? 'text-[var(--warm)] bg-[var(--warm-muted)] border-[var(--warm)]/30'
                            : pl.status === 'failed'
                              ? 'text-[var(--danger)] bg-[var(--danger-muted)] border-[var(--danger)]/30'
                              : 'text-[var(--muted)] bg-[var(--surface)] border-[var(--border)]'
                      }`}
                    >
                      {pl.status === 'completed' ? (
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      ) : pl.status === 'failed' || pl.status === 'partial' ? (
                        <AlertCircle className="w-2.5 h-2.5" />
                      ) : null}
                      {pl.status}
                    </span>
                  </div>

                  <div className="text-[11px] font-mono text-[var(--muted)]">
                    Indexed: <strong className="text-[var(--text)]">{pl.indexedCount}</strong>
                    {pl.totalReportedByPlatform !== null && (
                      <span> / {pl.totalReportedByPlatform}</span>
                    )}
                  </div>

                  {pl.limitationNote && (
                    <p className="text-[10px] text-[var(--muted)] leading-snug line-clamp-2">{pl.limitationNote}</p>
                  )}

                  {canSync && (
                    <button
                      type="button"
                      disabled={syncingPlatform !== null}
                      onClick={() => handleCatalogSync(pl.platform as any, 'full')}
                      className="text-[11px] font-mono text-[var(--accent)] hover:underline text-left disabled:opacity-40"
                    >
                      {syncingPlatform === pl.platform ? 'Syncing...' : 'Sync platform →'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Search & Multi-Facet Filter Bar */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Library className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
              Multi-Platform Problem Library ({pagination.total} matching)
            </h3>
          </div>
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by problem title, topic, pattern, company, or platform..."
            className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2">
          <select
            aria-label="Filter by Platform"
            value={platform}
            onChange={e => { setPlatform(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Platforms</option>
            {(facets?.platforms || []).map(pl => (
              <option key={pl.slug} value={pl.slug}>
                {pl.name} ({pl.count})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Difficulty"
            value={difficulty}
            onChange={e => { setDifficulty(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>

          <select
            aria-label="Filter by Topic"
            value={topic}
            onChange={e => { setTopic(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Topics</option>
            {(facets?.topics || []).map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <select
            aria-label="Filter by DSA Pattern"
            value={pattern}
            onChange={e => { setPattern(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All DSA Patterns</option>
            {(facets?.patterns || []).map(pat => (
              <option key={pat.slug} value={pat.slug}>{pat.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Company"
            value={company}
            onChange={e => { setCompany(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Companies</option>
            {(facets?.companies || []).map(comp => (
              <option key={comp} value={comp}>{comp}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={status}
            onChange={e => { setStatus(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Statuses</option>
            <option value="unsolved">Unsolved</option>
            <option value="solved">Solved</option>
            <option value="attempted">Attempted</option>
            <option value="revision">Revision</option>
          </select>

          <select
            aria-label="Filter by Collection"
            value={collection}
            onChange={e => { setCollection(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All Collections</option>
            {(facets?.collections || []).map(col => (
              <option key={col.slug} value={col.slug}>{col.title}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Results List */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        {loading && items.length === 0 ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-16 bg-[var(--bg)] rounded-lg" />
            <div className="h-16 bg-[var(--bg)] rounded-lg" />
            <div className="h-16 bg-[var(--bg)] rounded-lg" />
          </div>
        ) : items.length > 0 ? (
          <div className="space-y-2">
            {items.map(prob => (
              <PracticeProblemRow
                key={prob.id}
                problem={prob}
                onStatusChange={handleStatusChange}
                updatingId={updatingId}
              />
            ))}
          </div>
        ) : (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text)]">No matching problems found</p>
            <p className="text-xs text-[var(--muted)]">
              Try adjusting your search query or clearing some active filters.
            </p>
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-xs">
            <span className="font-mono text-[var(--muted)]">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40 hover:bg-[var(--surface-hover)] transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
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
    </div>
  );
};
