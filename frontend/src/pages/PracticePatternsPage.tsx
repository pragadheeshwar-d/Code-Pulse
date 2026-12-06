import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Grid3X3,
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Lightbulb,
  Compass
} from 'lucide-react';
import { api } from '../services/api';
import { PracticePattern, PracticeProblem, PracticeStatus } from '../types';
import { PracticeProblemRow } from '../components/PracticeProblemRow';
import { useToast } from '../components/Toast';

export const PracticePatternsPage: React.FC = () => {
  const { error: toastError, success: toastSuccess } = useToast();
  const [patterns, setPatterns] = useState<PracticePattern[]>([]);
  const [summary, setSummary] = useState<{
    totalIndexedUniqueProblems: number;
    totalVerifiedSolved: number;
    totalUnsolved: number;
    totalPatterns: number;
  }>({
    totalIndexedUniqueProblems: 0,
    totalVerifiedSolved: 0,
    totalUnsolved: 0,
    totalPatterns: 30
  });

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Per-pattern paginated problem state
  const [patProblems, setPatProblems] = useState<PracticeProblem[]>([]);
  const [patPagination, setPatPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [patLoading, setPatLoading] = useState(false);
  const [patPlatform, setPatPlatform] = useState('all');
  const [patDifficulty, setPatDifficulty] = useState('all');
  const [patStatus, setPatStatus] = useState('all');
  const [patSearch, setPatSearch] = useState('');
  const [patSort, setPatSort] = useState<'difficulty' | 'title' | 'platform'>('difficulty');
  const [patPage, setPatPage] = useState(1);

  const loadPatterns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPracticePatterns();
      setPatterns(res.patterns);
      setSummary(res.summary);
      if (res.patterns.length > 0 && !expandedSlug) {
        setExpandedSlug(res.patterns[0].slug);
      }
    } catch (err: any) {
      toastError('Failed to load DSA patterns', err.message);
    } finally {
      setLoading(false);
    }
  }, [toastError, expandedSlug]);

  useEffect(() => {
    loadPatterns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPatternProblems = useCallback(
    async (slug: string) => {
      setPatLoading(true);
      try {
        const res = await api.getPracticePatternProblems(slug, {
          platform: patPlatform,
          difficulty: patDifficulty,
          status: patStatus,
          search: patSearch,
          sort: patSort,
          page: patPage,
          limit: 20
        });
        setPatProblems(res.items);
        setPatPagination(res.pagination);
      } catch (err: any) {
        toastError('Failed to load pattern problems', err.message);
      } finally {
        setPatLoading(false);
      }
    },
    [patPlatform, patDifficulty, patStatus, patSearch, patSort, patPage, toastError]
  );

  useEffect(() => {
    if (expandedSlug) {
      loadPatternProblems(expandedSlug);
    }
  }, [expandedSlug, loadPatternProblems]);

  const handleTogglePattern = (slug: string) => {
    if (expandedSlug === slug) {
      setExpandedSlug(null);
      return;
    }
    setPatPlatform('all');
    setPatDifficulty('all');
    setPatStatus('all');
    setPatSearch('');
    setPatSort('difficulty');
    setPatPage(1);
    setExpandedSlug(slug);
  };

  const handleStatusChange = async (problemId: string, nextStatus: PracticeStatus) => {
    setUpdatingId(problemId);
    try {
      await api.updatePracticeProgress(problemId, nextStatus);
      toastSuccess('Progress updated', `Marked problem as ${nextStatus}.`);
      const res = await api.getPracticePatterns();
      setPatterns(res.patterns);
      setSummary(res.summary);
      if (expandedSlug) {
        await loadPatternProblems(expandedSlug);
      }
    } catch (err: any) {
      toastError('Update failed', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(patterns.map(p => p.category)))],
    [patterns]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patterns.filter(p => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (q && !`${p.name} ${p.category} ${p.explanation}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [patterns, selectedCategory, search]);

  if (loading && patterns.length === 0) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
        <div className="h-72 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Dynamic Summary & Pattern Filter Bar */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
              {summary.totalPatterns} DSA Patterns · {summary.totalVerifiedSolved}/{summary.totalIndexedUniqueProblems} Unique Problems Solved
            </h3>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search patterns..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* Dynamic Coverage Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
            <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Indexed Unique</span>
            <p className="font-mono font-semibold text-[var(--text)] mt-0.5">{summary.totalIndexedUniqueProblems}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
            <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Verified Solved</span>
            <p className="font-mono font-semibold text-[var(--accent)] mt-0.5">{summary.totalVerifiedSolved}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
            <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Unsolved</span>
            <p className="font-mono font-semibold text-[var(--warm)] mt-0.5">{summary.totalUnsolved}</p>
          </div>
          <div className="p-2 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
            <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Indexed Patterns</span>
            <p className="font-mono font-semibold text-[var(--text)] mt-0.5">{summary.totalPatterns}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                selectedCategory === cat
                  ? 'bg-[var(--surface-active)] text-[var(--accent)] border-[var(--accent)]/40 font-semibold'
                  : 'bg-[var(--bg)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]'
              }`}
            >
              {cat === 'all' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Patterns Accordion List */}
      <div className="space-y-3">
        {filtered.map(pat => {
          const isOpen = expandedSlug === pat.slug;
          return (
            <div
              key={pat.id}
              className="rounded-xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => handleTogglePattern(pat.slug)}
                className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)] transition-colors"
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5 sm:mt-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0 mt-0.5 sm:mt-0" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-semibold text-[var(--text)]">{pat.name}</h4>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--muted)]">
                        {pat.category}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--muted)]">
                        {pat.beginnerCount}E · {pat.intermediateCount}M · {pat.advancedCount}H
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-0.5 line-clamp-1">{pat.explanation}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 sm:w-56">
                  <div className="flex-1 h-1.5 bg-[var(--bg)] rounded-full overflow-hidden border border-[var(--border)]">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-all"
                      style={{ width: `${Math.min(100, pat.completionPercentage)}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono text-[var(--text)] w-24 text-right">
                    {pat.solvedCount}/{pat.totalCount} ({pat.completionPercentage}%)
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="p-4 pt-0 border-t border-[var(--border-subtle)] space-y-4">
                  {/* Pattern Guide */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
                    <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--accent)] uppercase">
                        <Compass className="w-3.5 h-3.5" />
                        When to use it
                      </div>
                      <p className="text-xs text-[var(--text)]/90 leading-relaxed">{pat.when_to_use}</p>
                    </div>

                    <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--warm)] uppercase">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Recognition Signals
                      </div>
                      <ul className="space-y-1">
                        {pat.recognition_signals.map((sig, idx) => (
                          <li key={idx} className="text-xs text-[var(--muted)] flex items-center gap-2">
                            <span className="w-1 h-1 rounded-full bg-[var(--accent)] shrink-0" />
                            <span>{sig}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Per-Pattern Filters, Search & Sort */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={patSearch}
                        onChange={e => { setPatSearch(e.target.value); setPatPage(1); }}
                        placeholder="Search in pattern..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <select
                      aria-label="Filter pattern by Platform"
                      value={patPlatform}
                      onChange={e => { setPatPlatform(e.target.value); setPatPage(1); }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="all">All Platforms</option>
                      <option value="leetcode">LeetCode</option>
                      <option value="codeforces">Codeforces</option>
                      <option value="codechef">CodeChef</option>
                      <option value="geeksforgeeks">GeeksforGeeks</option>
                      <option value="atcoder">AtCoder</option>
                      <option value="hackerrank">HackerRank</option>
                      <option value="hackerearth">HackerEarth</option>
                    </select>

                    <select
                      aria-label="Filter pattern by Difficulty"
                      value={patDifficulty}
                      onChange={e => { setPatDifficulty(e.target.value); setPatPage(1); }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="all">All Difficulties</option>
                      <option value="Easy">Beginner (Easy)</option>
                      <option value="Medium">Intermediate (Medium)</option>
                      <option value="Hard">Advanced (Hard)</option>
                    </select>

                    <select
                      aria-label="Filter pattern by Status"
                      value={patStatus}
                      onChange={e => { setPatStatus(e.target.value); setPatPage(1); }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="all">All Statuses</option>
                      <option value="unsolved">Unsolved</option>
                      <option value="solved">Solved</option>
                      <option value="attempted">Attempted</option>
                      <option value="revision">Revision</option>
                    </select>

                    <select
                      aria-label="Sort pattern problems"
                      value={patSort}
                      onChange={e => { setPatSort(e.target.value as any); setPatPage(1); }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="difficulty">Sort: Difficulty</option>
                      <option value="title">Sort: Title (A-Z)</option>
                      <option value="platform">Sort: Platform</option>
                    </select>
                  </div>

                  {/* Paginated Problems */}
                  {patLoading && patProblems.length === 0 ? (
                    <div className="space-y-2 animate-pulse">
                      <div className="h-14 bg-[var(--bg)] rounded-lg" />
                      <div className="h-14 bg-[var(--bg)] rounded-lg" />
                    </div>
                  ) : patProblems.length > 0 ? (
                    <div className="space-y-2">
                      {patProblems.map(prob => (
                        <PracticeProblemRow
                          key={prob.id}
                          problem={prob}
                          onStatusChange={handleStatusChange}
                          updatingId={updatingId}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--muted)] py-6 text-center">
                      No problems match your filters in {pat.name}.
                    </p>
                  )}

                  {/* Pagination Footer */}
                  {patPagination.totalPages > 1 && (
                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs">
                      <span className="font-mono text-[var(--muted)]">
                        Page {patPagination.page} of {patPagination.totalPages} ({patPagination.total} matching problems)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={patPagination.page <= 1}
                          onClick={() => setPatPage(p => Math.max(1, p - 1))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40 hover:bg-[var(--surface-hover)] transition"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Prev</span>
                        </button>
                        <button
                          type="button"
                          disabled={patPagination.page >= patPagination.totalPages}
                          onClick={() => setPatPage(p => Math.min(patPagination.totalPages, p + 1))}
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
        })}
      </div>
    </div>
  );
};
