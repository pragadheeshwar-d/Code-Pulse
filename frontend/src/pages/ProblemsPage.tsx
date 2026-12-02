import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ExternalLink,
  CheckCircle2,
  Filter,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  RefreshCw
} from 'lucide-react';
import { RecentProblem, PlatformCardData } from '../types';
import { api } from '../services/api';
import { ATCODER_INDEX_CATEGORIES, classifyAtCoderProblemIndex } from '../utils/platform';

interface ProblemsPageProps {
  problems: RecentProblem[];
  platforms?: PlatformCardData[];
  onConnectClick: () => void;
  onSync?: () => void;
  isSyncing?: boolean;
}

export const ProblemsPage: React.FC<ProblemsPageProps> = ({
  problems,
  platforms = [],
  onConnectClick,
  onSync,
  isSyncing = false
}) => {
  const connectedPlatforms = useMemo(() => platforms.filter(p => p.connected), [platforms]);
  const totalVerifiedSolved = useMemo(() => {
    return connectedPlatforms.reduce((sum, p) => sum + (p.stats?.total_solved || 0), 0);
  }, [connectedPlatforms]);
  // Sync filters with URL query parameters where possible
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialPlatform = urlParams ? urlParams.get('platform') || 'all' : 'all';
  const initialDiff = urlParams ? urlParams.get('difficulty') || 'all' : 'all';

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<string>(initialPlatform);
  const [selectedDiff, setSelectedDiff] = useState<string>(initialDiff);
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedAtCoderCategory, setSelectedAtCoderCategory] = useState<string>('all');
  const [backendAtCoderCategories, setBackendAtCoderCategories] = useState<Array<{ category: string; count: number }> | null>(null);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'difficulty' | 'title' | 'platform'>('newest');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 25;

  // Fetch single-query AtCoder index aggregation from backend when AtCoder is active or problems refresh
  useEffect(() => {
    let cancelled = false;
    api.getAtCoderProblemCategories()
      .then(res => {
        if (!cancelled && res && Array.isArray(res.categories)) {
          setBackendAtCoderCategories(res.categories);
        }
      })
      .catch(() => {
        // Fallback to local classification from loaded problems if offline/unauthenticated
      });
    return () => {
      cancelled = true;
    };
  }, [problems]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Extract unique topics for non-AtCoder platforms
  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    problems.forEach(p => {
      if (p.platform.toLowerCase() === 'atcoder') return;
      if (selectedPlatform !== 'all' && p.platform.toLowerCase() !== selectedPlatform.toLowerCase()) return;
      if (p.topic) {
        set.add(p.topic);
      }
    });
    return Array.from(set).sort();
  }, [problems, selectedPlatform]);

  // Compute AtCoder index categories (prefer backend aggregation, fallback to loaded problems)
  const atcoderCategories = useMemo(() => {
    if (backendAtCoderCategories && backendAtCoderCategories.length > 0) {
      return backendAtCoderCategories;
    }
    const counts: Record<string, number> = {};
    const seenIds = new Set<string>();
    problems.forEach(p => {
      if (p.platform.toLowerCase() !== 'atcoder') return;
      const uniqueKey = p.external_problem_id || p.slug || p.url || p.title;
      if (seenIds.has(uniqueKey)) return;
      seenIds.add(uniqueKey);
      const cat = p.atcoder_category || classifyAtCoderProblemIndex(p.external_problem_id || p.slug || p.url);
      counts[cat] = (counts[cat] || 0) + 1;
    });

    const ordered: Array<{ category: string; count: number }> = [];
    for (const cat of ATCODER_INDEX_CATEGORIES) {
      if (counts[cat] > 0) {
        ordered.push({ category: cat, count: counts[cat] });
      }
    }
    if (counts['Other'] > 0) {
      ordered.push({ category: 'Other', count: counts['Other'] });
    }
    return ordered;
  }, [backendAtCoderCategories, problems]);

  const platformCounts = useMemo(() => {
    const counts: Record<string, number> = { all: problems.length, leetcode: 0, codechef: 0, codeforces: 0, geeksforgeeks: 0, atcoder: 0 };
    problems.forEach(p => {
      const key = p.platform.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [problems]);

  const diffCounts = useMemo(() => {
    const counts: Record<string, number> = { all: problems.length, easy: 0, medium: 0, hard: 0 };
    problems.forEach(p => {
      const key = p.difficulty.toLowerCase();
      if (counts[key] !== undefined) counts[key]++;
    });
    return counts;
  }, [problems]);

  const isFiltered =
    selectedPlatform !== 'all' ||
    selectedDiff !== 'all' ||
    selectedTopic !== 'all' ||
    selectedAtCoderCategory !== 'all' ||
    !!debouncedSearch;

  const handleResetFilters = () => {
    setSelectedPlatform('all');
    setSelectedDiff('all');
    setSelectedTopic('all');
    setSelectedAtCoderCategory('all');
    setSearchTerm('');
    setDebouncedSearch('');
    setCurrentPage(1);
  };

  const filteredProblems = useMemo(() => {
    let result = problems.filter(p => {
      const isAtCoderProblem = p.platform.toLowerCase() === 'atcoder';
      const atcoderCat = isAtCoderProblem
        ? (p.atcoder_category || classifyAtCoderProblemIndex(p.external_problem_id || p.slug || p.url))
        : null;

      const matchesSearch = !debouncedSearch ||
        p.title.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        (p.external_problem_id && p.external_problem_id.toLowerCase().includes(debouncedSearch.toLowerCase())) ||
        (p.topic && p.topic.toLowerCase().includes(debouncedSearch.toLowerCase())) ||
        (atcoderCat && atcoderCat.toLowerCase().includes(debouncedSearch.toLowerCase()));
      const matchesPlatform = selectedPlatform === 'all' || p.platform.toLowerCase() === selectedPlatform.toLowerCase();
      const matchesDiff = selectedDiff === 'all' || p.difficulty.toLowerCase() === selectedDiff.toLowerCase();
      const matchesCategory = selectedPlatform === 'atcoder'
        ? (selectedAtCoderCategory === 'all' || atcoderCat === selectedAtCoderCategory)
        : (selectedTopic === 'all' || p.topic === selectedTopic);
      return matchesSearch && matchesPlatform && matchesDiff && matchesCategory;
    });

    result.sort((a, b) => {
      if (sortBy === 'newest') return new Date(b.date).getTime() - new Date(a.date).getTime();
      if (sortBy === 'oldest') return new Date(a.date).getTime() - new Date(b.date).getTime();
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'platform') return a.platform.localeCompare(b.platform);
      if (sortBy === 'difficulty') {
        const order: Record<string, number> = { easy: 1, medium: 2, hard: 3, other: 4 };
        const diffA = order[a.difficulty.toLowerCase()] || 4;
        const diffB = order[b.difficulty.toLowerCase()] || 4;
        return diffA - diffB;
      }
      return 0;
    });

    return result;
  }, [problems, debouncedSearch, selectedPlatform, selectedDiff, selectedTopic, selectedAtCoderCategory, sortBy]);

  // Pagination slice
  const totalPages = Math.ceil(filteredProblems.length / pageSize) || 1;
  const paginatedProblems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredProblems.slice(start, start + pageSize);
  }, [filteredProblems, currentPage, pageSize]);

  const getDifficultyBadge = (diff: string) => {
    switch (diff.toLowerCase()) {
      case 'easy':
        return 'text-[var(--accent)] bg-[var(--accent-muted)] border-[var(--accent)]/20';
      case 'medium':
        return 'text-[var(--warm)] bg-[var(--warm-muted)] border-[var(--warm)]/20';
      case 'hard':
        return 'text-[var(--danger)] bg-[var(--danger-muted)] border-[var(--danger)]/20';
      default:
        return 'text-[var(--muted)] bg-[var(--surface-active)] border-[var(--border)]';
    }
  };

  const getPlatformLabel = (platform: string) => {
    switch (platform.toLowerCase()) {
      case 'leetcode':
        return <span className="text-[var(--warm)] font-medium">LeetCode</span>;
      case 'codechef':
        return <span className="text-[var(--warm)] font-medium">CodeChef</span>;
      case 'geeksforgeeks':
        return <span className="text-[var(--accent)] font-medium">GFG</span>;
      case 'codeforces':
        return <span className="text-[var(--accent)] font-medium">Codeforces</span>;
      case 'atcoder':
        return <span className="text-[var(--accent)] font-medium">AtCoder</span>;
      default:
        return <span className="text-[var(--text)] font-medium capitalize">{platform}</span>;
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header Bar with stats and instant search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text)] tracking-tight font-sans">
              Problems
            </h2>
            {totalVerifiedSolved > 0 ? (
              <span className="px-2.5 py-0.5 rounded text-xs font-mono font-semibold bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/30 flex items-center gap-1.5 shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                {totalVerifiedSolved} Verified Solved ({filteredProblems.length === problems.length ? `${problems.length} in view` : `${filteredProblems.length} of ${problems.length} in view`})
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-xs font-mono font-medium bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]">
                {filteredProblems.length} solved
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Unified library of verified solved problems across all connected coding platforms
          </p>
        </div>

        {/* Global Search Input */}
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search problems, topics..."
            className="w-full pl-9 pr-3 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)] placeholder-[var(--muted)]/60 focus:outline-none focus:border-[var(--accent)] min-h-[34px] font-sans"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)] hover:text-[var(--text)] font-mono"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Connected Profiles Status Bar */}
      {connectedPlatforms.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--muted)] font-mono text-[11px] font-semibold uppercase tracking-wider">
              Connected:
            </span>
            {connectedPlatforms.map(p => (
              <div
                key={p.platform}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs font-mono"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0 animate-pulse" />
                <span className="font-semibold capitalize text-[var(--text)]">{p.platform}</span>
                <span className="text-[var(--muted)]">(@{p.username})</span>
                {p.stats?.total_solved !== undefined && (
                  <span className="text-[var(--accent)] font-bold">• {p.stats.total_solved} solved</span>
                )}
              </div>
            ))}
          </div>
          {onSync && (
            <button
              onClick={onSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-hover)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-[var(--text)] text-xs font-medium transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-[var(--accent)]' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Solves'}</span>
            </button>
          )}
        </div>
      )}

      {/* 2. Compact Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {/* Platform filter */}
        <select
          aria-label="Filter by platform"
          value={selectedPlatform}
          onChange={e => {
            const nextPlatform = e.target.value;
            setSelectedPlatform(nextPlatform);
            setSelectedTopic('all');
            setSelectedAtCoderCategory('all');
            setCurrentPage(1);
          }}
          className="px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[32px] font-medium"
        >
          <option value="all">All Platforms ({platformCounts.all || 0})</option>
          <option value="codechef">CodeChef ({platformCounts.codechef || 0})</option>
          <option value="codeforces">Codeforces ({platformCounts.codeforces || 0})</option>
          <option value="leetcode">LeetCode ({platformCounts.leetcode || 0})</option>
          <option value="geeksforgeeks">GeeksforGeeks ({platformCounts.geeksforgeeks || 0})</option>
          <option value="atcoder">AtCoder ({platformCounts.atcoder || 0})</option>
        </select>

        {/* Difficulty filter */}
        <select
          value={selectedDiff}
          onChange={e => {
            setSelectedDiff(e.target.value);
            setCurrentPage(1);
          }}
          className="px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[32px] font-medium"
        >
          <option value="all">All Difficulties ({diffCounts.all || 0})</option>
          <option value="easy">Easy ({diffCounts.easy || 0})</option>
          <option value="medium">Medium ({diffCounts.medium || 0})</option>
          <option value="hard">Hard ({diffCounts.hard || 0})</option>
        </select>

        {/* Platform-specific Category / Topic filter */}
        {selectedPlatform === 'atcoder' ? (
          <select
            aria-label="Filter by AtCoder problem index"
            value={selectedAtCoderCategory}
            onChange={e => {
              setSelectedAtCoderCategory(e.target.value);
              setCurrentPage(1);
            }}
            className="px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[32px] font-medium max-w-[180px] truncate"
          >
            <option value="all">All AtCoder Problems</option>
            {atcoderCategories.map(({ category, count }) => (
              <option key={category} value={category}>
                {category} ({count})
              </option>
            ))}
          </select>
        ) : (
          availableTopics.length > 0 && (
            <select
              aria-label="Filter by topic"
              value={selectedTopic}
              onChange={e => {
                setSelectedTopic(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[32px] font-medium max-w-[150px] truncate"
            >
              <option value="all">All Topics</option>
              {availableTopics.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          )
        )}

        {/* Reset filters shortcut button */}
        {isFiltered && (
          <button
            onClick={handleResetFilters}
            className="px-2.5 py-1.5 rounded-md bg-[var(--surface-hover)] hover:bg-[var(--surface-active)] text-xs text-[var(--accent)] font-medium border border-[var(--border)] transition inline-flex items-center gap-1.5"
          >
            <span>Reset filters</span>
            <span className="font-mono text-[11px]">×</span>
          </button>
        )}

        {/* Sort by */}
        <div className="ml-auto flex items-center gap-1.5">
          <ArrowUpDown className="w-3 h-3 text-[var(--muted)]" />
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-md text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[32px] font-medium"
          >
            <option value="newest">Recently Solved</option>
            <option value="oldest">Oldest Solved</option>
            <option value="difficulty">Difficulty</option>
            <option value="title">Alphabetical</option>
            <option value="platform">Platform</option>
          </select>
        </div>
      </div>

      {/* 3. Problems Table List (Linear / GitHub style) */}
      {filteredProblems.length > 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
          <div className="overflow-x-auto touch-scroll">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg)]/60 text-[var(--muted)] font-mono text-[11px] uppercase tracking-wider">
                  <th className="py-2.5 px-3.5 w-8 text-center font-normal">Status</th>
                  <th className="py-2.5 px-3.5 font-normal">Problem</th>
                  <th className="py-2.5 px-3.5 font-normal">Platform</th>
                  <th className="py-2.5 px-3.5 font-normal">Difficulty</th>
                  <th className="py-2.5 px-3.5 font-normal">Topic</th>
                  <th className="py-2.5 px-3.5 font-normal">Solved Date</th>
                  <th className="py-2.5 px-3.5 text-right font-normal">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-sans">
                {paginatedProblems.map((p, idx) => (
                  <tr
                    key={`${p.platform}-${p.id || p.title}-${idx}`}
                    className="hover:bg-[var(--surface-hover)] transition-colors group"
                  >
                    <td className="py-2.5 px-3.5 text-center">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] inline-block" />
                    </td>
                    <td className="py-2.5 px-3.5 font-medium text-[var(--text)] max-w-xs truncate">
                      {p.url ? (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:text-[var(--accent)] transition-colors"
                        >
                          {p.title}
                        </a>
                      ) : (
                        p.title
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-xs font-mono">
                      {getPlatformLabel(p.platform)}
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${getDifficultyBadge(
                          p.difficulty
                        )}`}
                      >
                        {p.difficulty}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-[var(--muted)] text-[11px]">
                      {(() => {
                        const displayTag = p.platform.toLowerCase() === 'atcoder'
                          ? (p.atcoder_category || classifyAtCoderProblemIndex(p.external_problem_id || p.slug || p.url))
                          : p.topic;
                        return displayTag ? (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] font-mono">
                            {displayTag}
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]/40 font-mono">—</span>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 px-3.5 text-[var(--muted)] font-mono text-[11px] whitespace-nowrap">
                      {formatDate(p.date)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      {p.url && (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--accent)] font-medium transition-colors"
                        >
                          <span>View</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--bg)]/50 border-t border-[var(--border)] text-xs text-[var(--muted)] font-mono">
            <div>
              Showing <strong className="text-[var(--text)]">{(currentPage - 1) * pageSize + 1}</strong> to{' '}
              <strong className="text-[var(--text)]">
                {Math.min(currentPage * pageSize, filteredProblems.length)}
              </strong>{' '}
              of <strong className="text-[var(--text)]">{filteredProblems.length}</strong> problems
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="p-1 rounded bg-[var(--surface)] border border-[var(--border)] disabled:opacity-40 hover:text-[var(--text)] transition"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="p-1 rounded bg-[var(--surface)] border border-[var(--border)] disabled:opacity-40 hover:text-[var(--text)] transition"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : problems.length > 0 ? (
        <div className="p-8 text-center rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full bg-[var(--surface-active)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)]">
            <Filter className="w-5 h-5 text-[var(--accent)]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              No problems match {selectedPlatform !== 'all' ? `platform "${selectedPlatform}"` : 'your active filters'}
            </p>
            <p className="text-xs text-[var(--muted)] max-w-md mx-auto mt-1">
              {(() => {
                const targetPlatform = connectedPlatforms.find(
                  cp => cp.platform.toLowerCase() === selectedPlatform.toLowerCase()
                );
                const handle = targetPlatform?.username ? `(@${targetPlatform.username})` : '';
                const totalSolved = targetPlatform?.stats?.total_solved;
                const loadedPlatforms = Object.entries(platformCounts)
                  .filter(([plat, count]) => plat !== 'all' && count > 0)
                  .map(([plat, count]) => `${plat === 'leetcode' ? 'LeetCode' : plat === 'codechef' ? 'CodeChef' : plat === 'codeforces' ? 'Codeforces' : 'GFG'} (${count})`)
                  .join(', ');

                if (selectedPlatform === 'leetcode') {
                  return `LeetCode ${handle} ${totalSolved ? `has ${totalSolved} verified solved problems on your profile, but ` : ''}0 recent solves within LeetCode's active 30-day sync window. You have ${problems.length} solved problems loaded from ${loadedPlatforms || 'other platforms'}.`;
                }
                if (selectedPlatform === 'geeksforgeeks') {
                  return `GeeksforGeeks ${handle} ${totalSolved ? `has ${totalSolved} verified solves on your profile, but ` : ''}GFG's public profile does not expose individual recent problem titles. You have ${problems.length} solved problems loaded from ${loadedPlatforms || 'other platforms'}.`;
                }
                return `You have ${problems.length} verified solved problems loaded in your library. Try clearing your search query or adjusting your filters.`;
              })()}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              onClick={handleResetFilters}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition"
            >
              Show All Platforms ({problems.length})
            </button>
            {Object.entries(platformCounts)
              .filter(([plat, count]) => plat !== 'all' && plat !== selectedPlatform.toLowerCase() && count > 0)
              .map(([plat, count]) => (
                <button
                  key={plat}
                  onClick={() => { setSelectedPlatform(plat); setCurrentPage(1); }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--surface-hover)] border border-[var(--border)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text)] transition capitalize"
                >
                  View {plat === 'leetcode' ? 'LeetCode' : plat === 'codechef' ? 'CodeChef' : plat === 'codeforces' ? 'Codeforces' : 'GFG'} ({count})
                </button>
              ))}
          </div>
        </div>
      ) : (
        <div className="p-8 text-center rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full bg-[var(--surface-active)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)]">
            <CheckCircle2 className="w-5 h-5 text-[var(--accent)]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              {connectedPlatforms.length > 0
                ? 'No recent submissions in active sync window'
                : 'No problems found'}
            </p>
            <p className="text-xs text-[var(--muted)] max-w-md mx-auto mt-1">
              {connectedPlatforms.length > 0
                ? `Your profile is connected (${connectedPlatforms.map(p => `${p.platform}: @${p.username}`).join(', ')} with ${totalVerifiedSolved} verified solved problems). Platform sync APIs export recently accepted submissions; any new problems you submit on your connected platforms will appear here automatically.`
                : 'Connect your LeetCode, Codeforces, or CodeChef account to import verified problem solves.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {connectedPlatforms.length > 0 ? (
              onSync && (
                <button
                  onClick={onSync}
                  disabled={isSyncing}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing accounts...' : 'Sync Solves Now'}</span>
                </button>
              )
            ) : (
              <button
                onClick={onConnectClick}
                className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition"
              >
                Connect platform
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
