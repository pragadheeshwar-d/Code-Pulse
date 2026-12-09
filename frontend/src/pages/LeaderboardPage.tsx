import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  TrendingUp,
  TrendingDown,
  Minus,
  Search,
  RefreshCw,
  Users,
  CheckCircle2,
  Crown,
  Medal,
  Flame,
  Filter,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  UserPlus,
  UserCheck,
  ExternalLink,
  X,
  BarChart2,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { api } from '../services/api';
import { PlatformIcon } from '../components/PlatformIcon';
import {
  LeaderboardCategory,
  LeaderboardDeveloperDetail,
  LeaderboardEntry,
  LeaderboardHistoryResponse,
  LeaderboardMyRanking,
  LeaderboardOverview,
  LeaderboardPeriod,
  PlatformType,
  UserProfile
} from '../types';

interface LeaderboardPageProps {
  user: UserProfile | null;
  onViewMyProfile: () => void;
  onOpenPublicProfile: (username: string) => void;
  onConnectPlatform: () => void;
}

const CATEGORY_TABS: Array<{ id: LeaderboardCategory; label: string; description: string }> = [
  { id: 'global', label: 'Global', description: 'Normalized overall score across all verified platforms' },
  { id: 'monthly', label: 'Monthly', description: 'Verified problems solved in the current calendar month' },
  { id: 'streaks', label: 'Streak Masters', description: 'Longest active consecutive coding streaks' },
  { id: 'problems', label: 'Problem Solvers', description: 'Total verified unique problems solved' },
  { id: 'contests', label: 'Contest Champions', description: 'Normalized competitive contest rating performance' },
  { id: 'improved', label: 'Most Improved', description: 'Recent solved and rating progression' },
  { id: 'friends', label: 'Friends', description: 'Developers you follow on CodePulse' }
];

const PLATFORM_LABELS: Record<PlatformType, string> = {
  leetcode: 'LeetCode',
  codechef: 'CodeChef',
  codeforces: 'Codeforces',
  geeksforgeeks: 'GeeksforGeeks',
  atcoder: 'AtCoder'
};

export const LeaderboardPage: React.FC<LeaderboardPageProps> = ({
  user,
  onViewMyProfile,
  onOpenPublicProfile,
  onConnectPlatform
}) => {
  const [category, setCategory] = useState<LeaderboardCategory>('global');
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [platform, setPlatform] = useState<'all' | PlatformType>('all');
  const [country, setCountry] = useState<string>('all');
  const [college, setCollege] = useState<string>('all');
  const [minProblems, setMinProblems] = useState<number>(0);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(true);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  const [overview, setOverview] = useState<LeaderboardOverview | null>(null);
  const [myRank, setMyRank] = useState<LeaderboardMyRanking | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [podium, setPodium] = useState<LeaderboardEntry[]>([]);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [totalEntries, setTotalEntries] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Preferences inline editor
  const [showPrefsModal, setShowPrefsModal] = useState<boolean>(false);
  const [prefCollege, setPrefCollege] = useState<string>('');
  const [prefCountry, setPrefCountry] = useState<string>('');
  const [prefVisibility, setPrefVisibility] = useState<'public' | 'private'>('public');
  const [savingPrefs, setSavingPrefs] = useState<boolean>(false);

  // Developer detail & ranking history drawer/modal
  const [selectedDev, setSelectedDev] = useState<LeaderboardDeveloperDetail | null>(null);
  const [devHistory, setDevHistory] = useState<LeaderboardHistoryResponse | null>(null);
  const [historyRange, setHistoryRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [loadingDev, setLoadingDev] = useState<boolean>(false);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadHeaderData = useCallback(async () => {
    const [ov, me] = await Promise.all([
      api.getLeaderboardOverview().catch(() => null),
      api.getLeaderboardMe().catch(() => null)
    ]);
    if (ov) setOverview(ov);
    if (me) {
      setMyRank(me);
      setPrefCollege(me.college || '');
      setPrefCountry(me.country || '');
      setPrefVisibility(me.visibility || 'public');
    }
  }, []);

  const loadRankings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getLeaderboardRankings(category, {
        period,
        platform,
        country,
        college,
        minProblems: minProblems > 0 ? minProblems : undefined,
        verifiedOnly,
        search: debouncedSearch || undefined,
        page,
        limit: 20
      });
      setEntries(res.items || []);
      setPodium(res.podium || []);
      setTotalPages(res.pagination?.totalPages || 0);
      setTotalEntries(res.pagination?.total || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load leaderboard rankings');
      setEntries([]);
      setPodium([]);
    } finally {
      setLoading(false);
    }
  }, [category, period, platform, country, college, minProblems, verifiedOnly, debouncedSearch, page]);

  useEffect(() => {
    loadHeaderData();
  }, [loadHeaderData]);

  useEffect(() => {
    loadRankings();
  }, [loadRankings]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await api.refreshLeaderboard().catch(() => null);
      await Promise.all([loadHeaderData(), loadRankings()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenDeveloper = async (username: string) => {
    setLoadingDev(true);
    setSelectedDev(null);
    setDevHistory(null);
    try {
      const [detail, hist] = await Promise.all([
        api.getLeaderboardDeveloper(username),
        api.getLeaderboardHistory(username, historyRange).catch(() => null)
      ]);
      setSelectedDev(detail);
      setDevHistory(hist);
    } catch (err: any) {
      setError(err?.message || 'Unable to load developer details');
    } finally {
      setLoadingDev(false);
    }
  };

  useEffect(() => {
    if (!selectedDev) return;
    api
      .getLeaderboardHistory(selectedDev.username, historyRange)
      .then((h) => setDevHistory(h))
      .catch(() => setDevHistory(null));
  }, [historyRange, selectedDev?.username]);

  const handleToggleFollow = async (username: string, currentlyFollowing: boolean) => {
    try {
      if (currentlyFollowing) {
        await api.unfollowDeveloper(username);
      } else {
        await api.followDeveloper(username);
      }
      setEntries((prev) =>
        prev.map((e) => (e.username === username ? { ...e, is_following: !currentlyFollowing } : e))
      );
      if (selectedDev && selectedDev.username === username) {
        setSelectedDev({ ...selectedDev, is_following: !currentlyFollowing });
      }
      if (category === 'friends') {
        loadRankings();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to update follow status');
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const updated = await api.updateLeaderboardPreferences({
        college: prefCollege.trim() || null,
        country: prefCountry.trim() || null,
        visibility: prefVisibility
      });
      setMyRank(updated);
      setShowPrefsModal(false);
      await Promise.all([loadHeaderData(), loadRankings()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to save preferences');
    } finally {
      setSavingPrefs(false);
    }
  };

  const resetFilters = () => {
    setPeriod('all');
    setPlatform('all');
    setCountry('all');
    setCollege('all');
    setMinProblems(0);
    setVerifiedOnly(true);
    setSearchInput('');
    setPage(1);
  };

  const activeCategoryMeta = useMemo(
    () => CATEGORY_TABS.find((t) => t.id === category) || CATEGORY_TABS[0],
    [category]
  );

  const renderRankDelta = (change: number | null) => {
    if (change === null || change === undefined || change === 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-mono text-[var(--muted)]">
          <Minus className="w-3 h-3" />
          <span>—</span>
        </span>
      );
    }
    if (change > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold text-emerald-500">
          <TrendingUp className="w-3 h-3" />
          <span>+{change}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold text-rose-500">
        <TrendingDown className="w-3 h-3" />
        <span>{change}</span>
      </span>
    );
  };

  // Podium arrangement: 2nd (left), 1st (center), 3rd (right)
  const podiumOrder = useMemo(() => {
    if (podium.length === 0) return [];
    const first = podium[0];
    const second = podium[1];
    const third = podium[2];
    const arranged: Array<{ entry: LeaderboardEntry; place: 1 | 2 | 3 }> = [];
    if (second) arranged.push({ entry: second, place: 2 });
    if (first) arranged.push({ entry: first, place: 1 });
    if (third) arranged.push({ entry: third, place: 3 });
    return arranged;
  }, [podium]);

  const userRankDelta =
    overview?.current_user_rank != null && overview?.current_user_previous_rank != null
      ? overview.current_user_previous_rank - overview.current_user_rank
      : null;

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-5 items-stretch lg:h-[calc(100vh-140px)] animate-liquid-reveal">
        {/* LEFT FIXED RAIL: Your Standing + Compact Filters */}
        <aside className="w-full lg:w-[300px] xl:w-[320px] shrink-0 space-y-3 lg:overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* 1. Personal Standing Card */}
          {myRank && (
            <div className="glass-panel rounded-2xl p-3.5 border border-[var(--accent)]/25 space-y-2.5">
              {myRank.ranked ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--accent)]">
                      Your Standing
                    </span>
                    {myRank.rank_change !== null && myRank.rank_change !== 0 && renderRankDelta(myRank.rank_change)}
                  </div>

                  {/* Hero Global Rank + Score */}
                  <div className="flex items-center justify-between gap-3 py-1">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-[var(--muted)]">Global Rank</div>
                      <div className="text-3xl font-bold font-mono text-[var(--text)] leading-tight tabular-nums">
                        {myRank.global_rank ?? '—'}
                      </div>
                    </div>
                    <div className="glass-pill px-3 py-1.5 rounded-xl text-right border border-[var(--accent)]/25">
                      <div className="text-[9px] font-mono uppercase text-[var(--muted)]">Score</div>
                      <div className="text-base font-bold font-mono text-[var(--accent)] tabular-nums">
                        {myRank.overall_score.toFixed(1)} <span className="text-[10px] font-normal text-[var(--muted)]">pts</span>
                      </div>
                    </div>
                  </div>

                  {/* Single Unified Stat Strip */}
                  <div className="grid grid-cols-4 divide-x divide-[var(--border)] py-2 rounded-xl bg-[var(--surface)]/70 border border-[var(--border-subtle)] text-center">
                    <div className="px-1">
                      <div className="text-[9px] font-mono text-[var(--muted)] uppercase">Country</div>
                      <div className="text-xs font-bold font-mono text-[var(--text)] mt-0.5 tabular-nums">
                        {myRank.country_rank ?? '—'}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[9px] font-mono text-[var(--muted)] uppercase">College</div>
                      <div className="text-xs font-bold font-mono text-[var(--text)] mt-0.5 tabular-nums">
                        {myRank.college_rank ?? '—'}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[9px] font-mono text-[var(--muted)] uppercase">Solved</div>
                      <div className="text-xs font-bold font-mono text-[var(--text)] mt-0.5 tabular-nums">
                        {myRank.verified_problems_count}
                      </div>
                    </div>
                    <div className="px-1">
                      <div className="text-[9px] font-mono text-[var(--muted)] uppercase">Streak</div>
                      <div className="text-xs font-bold font-mono text-[var(--warm)] mt-0.5 inline-flex items-center justify-center gap-0.5 tabular-nums">
                        <Flame className="w-3 h-3" />
                        <span>{myRank.current_streak}d</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onViewMyProfile}
                    className="liquid-btn w-full px-3 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white font-semibold text-xs shadow-sm text-center"
                  >
                    View My Profile
                  </button>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                    <AlertCircle className="w-4 h-4 text-[var(--warm)] shrink-0" />
                    <span>You are not ranked yet</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                    {myRank.unranked_reason} {myRank.next_step}
                  </p>
                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onConnectPlatform}
                      className="liquid-btn w-full px-3 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white font-semibold text-xs"
                    >
                      Connect &amp; Verify Platform
                    </button>
                    <button
                      type="button"
                      onClick={onViewMyProfile}
                      className="liquid-btn glass-pill w-full px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)]"
                    >
                      View My Profile
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. Compact Filter Panel */}
          <div
            className={`glass-panel rounded-2xl p-3.5 space-y-2.5 ${
              showMobileFilters ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)]">
              <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                <Filter className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Filters</span>
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-mono text-[var(--accent)] hover:underline"
              >
                Reset
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                    Period
                  </label>
                  <select
                    value={period}
                    onChange={(e) => {
                      setPeriod(e.target.value as LeaderboardPeriod);
                      setPage(1);
                    }}
                    className="w-full px-2 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[11px]"
                  >
                    <option value="all">All Time</option>
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                    Platform
                  </label>
                  <select
                    value={platform}
                    onChange={(e) => {
                      setPlatform(e.target.value as 'all' | PlatformType);
                      setPage(1);
                    }}
                    className="w-full px-2 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[11px]"
                  >
                    <option value="all">All Platforms</option>
                    <option value="leetcode">LeetCode</option>
                    <option value="codechef">CodeChef</option>
                    <option value="codeforces">Codeforces</option>
                    <option value="geeksforgeeks">GeeksforGeeks</option>
                    <option value="atcoder">AtCoder</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                    Country
                  </label>
                  <select
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setPage(1);
                    }}
                    className="w-full px-2 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[11px]"
                  >
                    <option value="all">All Countries</option>
                    {(overview?.filters.countries || []).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                    College
                  </label>
                  <select
                    value={college}
                    onChange={(e) => {
                      setCollege(e.target.value);
                      setPage(1);
                    }}
                    className="w-full px-2 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] text-[11px]"
                  >
                    <option value="all">All Colleges</option>
                    {(overview?.filters.colleges || []).map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Min Problems Solved
                </label>
                <input
                  type="number"
                  min={0}
                  value={minProblems}
                  onChange={(e) => {
                    setMinProblems(Math.max(0, Number(e.target.value) || 0));
                    setPage(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] font-mono text-[11px]"
                />
              </div>

              <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
                <span className="text-[11px] font-medium text-[var(--text)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Verified profiles only</span>
                </span>
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => {
                    setVerifiedOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>
        </aside>

        {/* RIGHT SCROLLABLE MAIN AREA: Category Tabs + Search/Refresh + Podium + Rankings Table */}
        <div className="flex-1 min-w-0 w-full space-y-4 lg:h-full lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          {/* Unified Search/Refresh + Category Tabs Toolbar */}
          <div className="glass-panel rounded-2xl p-3.5 space-y-3">
            {/* Row 1: Search & Actions */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search developers by name, handle, or college..."
                  aria-label="Search developers"
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="liquid-btn glass-pill px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]/40 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMobileFilters((v) => !v)}
                className="lg:hidden liquid-btn glass-pill px-3 py-2 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Filters</span>
              </button>
            </div>

            {/* Row 2: Category Tabs (no ugly scrollbar, wraps cleanly on desktop) */}
            <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {CATEGORY_TABS.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCategory(tab.id);
                      setPage(1);
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white shadow-[0_4px_14px_rgba(124,58,237,0.28)]'
                        : 'bg-[var(--surface)]/70 border border-[var(--border-subtle)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/30'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* D. Top 3 Podium */}
          {!loading && podiumOrder.length > 0 && page === 1 && (
            <div
              className={`grid grid-cols-1 gap-4 items-end ${
                podiumOrder.length === 1
                  ? 'md:grid-cols-1 max-w-md'
                  : podiumOrder.length === 2
                    ? 'md:grid-cols-2'
                    : 'md:grid-cols-3'
              }`}
            >
              {podiumOrder.map(({ entry, place }) => {
                const isFirst = place === 1;
                const badgeTone =
                  place === 1
                    ? 'border-amber-400/50 bg-gradient-to-b from-amber-400/15 to-[var(--surface)] shadow-[0_12px_32px_rgba(245,158,11,0.16)]'
                    : place === 2
                      ? 'border-slate-300/60 bg-gradient-to-b from-slate-300/15 to-[var(--surface)]'
                      : 'border-orange-400/45 bg-gradient-to-b from-orange-400/12 to-[var(--surface)]';
                const medalColor =
                  place === 1 ? 'text-amber-500' : place === 2 ? 'text-slate-400' : 'text-orange-500';

                return (
                  <div
                    key={entry.user_id}
                    onClick={() => handleOpenDeveloper(entry.username)}
                    className={`glass-panel rounded-2xl p-4 border cursor-pointer transition-transform hover:-translate-y-0.5 ${badgeTone} ${
                      isFirst ? 'md:pb-6 md:-mt-1' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-mono font-bold ${medalColor}`}>
                        {isFirst ? <Crown className="w-4 h-4" /> : <Medal className="w-4 h-4" />}
                        <span>{place}</span>
                      </span>
                      <span className="text-xs font-mono font-bold text-[var(--accent)]">
                        {entry.overall_score.toFixed(1)} pts
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      {entry.avatar_url ? (
                        <img
                          src={entry.avatar_url}
                          alt={entry.display_name}
                          className="w-11 h-11 rounded-full object-cover border border-[var(--border)] shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white font-bold text-sm flex items-center justify-center shrink-0">
                          {entry.display_name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--text)] truncate">
                          {entry.display_name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--muted)] truncate">
                          @{entry.username}
                        </div>
                        {entry.college && (
                          <div className="text-[10px] text-[var(--muted)] truncate mt-0.5">
                            {entry.college}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[var(--text)] font-semibold">
                        {entry.verified_problems_count} solved
                      </span>
                      <div className="flex items-center gap-1.5">
                        {entry.platforms.map((p) => (
                          <span
                            key={p.platform}
                            title={`${PLATFORM_LABELS[p.platform]}: ${p.total_solved} solved`}
                            className="w-6 h-6 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center"
                          >
                            <PlatformIcon platform={p.platform} className="w-3.5 h-3.5" label={PLATFORM_LABELS[p.platform]} />
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-[var(--danger-muted)] border border-[var(--danger)]/30 text-xs text-[var(--danger)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* E. Global Rankings Table (Desktop) & Cards (Mobile) */}
          <div className="glass-panel rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-5 space-y-3 animate-pulse">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-12 rounded-xl bg-[var(--surface-hover)]" />
                ))}
              </div>
            ) : entries.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[var(--text)]">No developers match these filters</p>
                <p className="text-xs text-[var(--muted)]">
                  {category === 'friends'
                    ? 'Follow developers from the Global tab to track their progress here.'
                    : 'Try clearing your filters or verify a platform account to join the leaderboard.'}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 liquid-btn glass-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[10px] font-mono uppercase tracking-wider text-[var(--muted)]">
                        <th className="py-3 px-4 w-20">Rank</th>
                        <th className="py-3 px-4">Developer</th>
                        <th className="py-3 px-4 text-right w-28">Solved</th>
                        <th className="py-3 px-4 text-right w-32">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                      {entries.map((entry) => {
                        const rankBadgeClass =
                          entry.rank === 1
                            ? 'bg-amber-400/20 text-amber-600 border-amber-400/45'
                            : entry.rank === 2
                              ? 'bg-slate-300/25 text-slate-600 border-slate-300/60'
                              : entry.rank === 3
                                ? 'bg-orange-400/20 text-orange-600 border-orange-400/45'
                                : 'bg-[var(--surface)] text-[var(--text)] border-[var(--border-subtle)]';

                        return (
                          <tr
                            key={entry.user_id}
                            onClick={() => handleOpenDeveloper(entry.username)}
                            className={`cursor-pointer transition-colors ${
                              entry.is_current_user
                                ? 'bg-[var(--accent-muted)]/60 hover:bg-[var(--accent-muted)]'
                                : 'hover:bg-[var(--surface-hover)]'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-full border text-xs font-mono font-bold tabular-nums ${rankBadgeClass}`}
                              >
                                {entry.rank}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                {entry.avatar_url ? (
                                  <img
                                    src={entry.avatar_url}
                                    alt={entry.display_name}
                                    className="w-9 h-9 rounded-full object-cover border border-[var(--border)] shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white font-bold text-xs flex items-center justify-center shrink-0">
                                    {entry.display_name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                                    <span className="truncate">{entry.display_name}</span>
                                    {entry.is_current_user && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[var(--accent)] text-white shrink-0">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--muted)] truncate">
                                    @{entry.username}
                                    {entry.college ? ` · ${entry.college}` : ''}
                                    {entry.country ? ` · ${entry.country}` : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-[var(--text)] tabular-nums">
                              {(category === 'monthly'
                                ? entry.monthly_problems_count
                                : entry.verified_problems_count
                              ).toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                <span className="font-mono font-bold text-[var(--accent)] tabular-nums">
                                  {entry.overall_score.toFixed(1)}
                                </span>
                                {entry.rank_change !== null &&
                                  entry.rank_change !== 0 &&
                                  renderRankDelta(entry.rank_change)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                  {entries.map((entry) => (
                    <div
                      key={entry.user_id}
                      onClick={() => handleOpenDeveloper(entry.username)}
                      className={`p-4 space-y-2.5 cursor-pointer ${
                        entry.is_current_user ? 'bg-[var(--accent-muted)]/50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-bold text-sm text-[var(--accent)]">
                            {entry.rank}
                          </span>
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {entry.display_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--text)] truncate">
                              {entry.display_name}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--muted)] truncate">
                              @{entry.username}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-[var(--accent)]">
                            {entry.overall_score.toFixed(1)} pts
                          </div>
                          <div>{renderRankDelta(entry.rank_change)}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)]">
                        <span>{entry.verified_problems_count} solved</span>
                        <span>{entry.current_streak}d streak</span>
                        <span>{entry.college || entry.country || 'Global'}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="px-4 py-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono text-[var(--muted)]">
                    <span>
                      Page {page} of {totalPages} ({totalEntries} developers)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="glass-pill px-2.5 py-1 rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="glass-pill px-2.5 py-1 rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Developer Detail & Ranking History Modal */}
      {(selectedDev || loadingDev) && (
        <div
          onClick={() => {
            setSelectedDev(null);
            setLoadingDev(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-modal rounded-3xl p-5 sm:p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-5 border border-[var(--border)]"
          >
            {loadingDev ? (
              <div className="py-12 text-center text-xs font-mono text-[var(--muted)]">
                Loading developer score breakdown & history...
              </div>
            ) : (
              selectedDev && (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white font-bold text-base flex items-center justify-center">
                        {selectedDev.display_name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-[var(--text)]">
                          {selectedDev.display_name}
                        </h3>
                        <p className="text-xs font-mono text-[var(--muted)]">
                          @{selectedDev.username}
                          {selectedDev.college ? ` · ${selectedDev.college}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!selectedDev.is_current_user && (
                        <button
                          type="button"
                          onClick={() => handleToggleFollow(selectedDev.username, selectedDev.is_following)}
                          className={`liquid-btn px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                            selectedDev.is_following
                              ? 'glass-pill text-[var(--text)]'
                              : 'bg-[var(--accent)] text-white'
                          }`}
                        >
                          {selectedDev.is_following ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                          <span>{selectedDev.is_following ? 'Following' : 'Follow'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const uname = selectedDev.username;
                          setSelectedDev(null);
                          onOpenPublicProfile(uname);
                        }}
                        className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)] inline-flex items-center gap-1"
                      >
                        <span>Profile</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDev(null)}
                        aria-label="Close"
                        className="p-1.5 rounded-xl text-[var(--muted)] hover:text-[var(--text)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Normalized Score Breakdown */}
                  <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                        <BarChart2 className="w-4 h-4 text-[var(--accent)]" />
                        <span>Score Breakdown ({selectedDev.scoring_version})</span>
                      </span>
                      <span className="font-bold text-[var(--accent)]">
                        {selectedDev.overall_score.toFixed(2)} / 100
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {[
                        { label: 'Problem Solving (35%)', val: selectedDev.problem_solving_score },
                        { label: 'Contest Performance (25%)', val: selectedDev.contest_score },
                        { label: 'Consistency (15%)', val: selectedDev.consistency_score },
                        { label: 'Difficulty (15%)', val: selectedDev.difficulty_score },
                        { label: 'Recent Improvement (10%)', val: selectedDev.improvement_score }
                      ].map((m) => (
                        <div key={m.label} className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-[var(--muted)]">{m.label}</span>
                            <span className="text-[var(--text)] font-semibold">{m.val.toFixed(1)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)]"
                              style={{ width: `${Math.min(100, m.val)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 12. Ranking History Chart */}
                  <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                          Ranking History
                        </h4>
                        <div className="text-[11px] font-mono text-[var(--muted)] mt-0.5 flex gap-3">
                          <span>Current: {devHistory?.current_rank ?? '—'}</span>
                          <span>Previous: {devHistory?.previous_rank ?? '—'}</span>
                          <span>Highest: {devHistory?.highest_rank ?? '—'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {(['7d', '30d', '90d', 'all'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setHistoryRange(r)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold uppercase ${
                              historyRange === r
                                ? 'bg-[var(--accent)] text-white'
                                : 'glass-pill text-[var(--muted)]'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    {devHistory && devHistory.history.length > 0 ? (
                      <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={devHistory.history}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                            <YAxis reversed allowDecimals={false} tick={{ fontSize: 10 }} />
                            <Tooltip />
                            <Line
                              type="monotone"
                              dataKey="rank"
                              stroke="#7C3AED"
                              strokeWidth={2}
                              dot={{ r: 3 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--muted)] font-mono py-6 text-center">
                        No historical ranking snapshots recorded yet for this timeframe.
                      </p>
                    )}
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* College / Country / Privacy Modal */}
      {showPrefsModal && (
        <div
          onClick={() => setShowPrefsModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSavePreferences}
            className="glass-modal rounded-3xl p-6 max-w-md w-full space-y-4 border border-[var(--border)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text)]">Leaderboard Preferences</h3>
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  College / Institution
                </label>
                <input
                  type="text"
                  value={prefCollege}
                  onChange={(e) => setPrefCollege(e.target.value)}
                  placeholder="e.g. Karpagam College of Engineering"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Country
                </label>
                <input
                  type="text"
                  value={prefCountry}
                  onChange={(e) => setPrefCountry(e.target.value)}
                  placeholder="e.g. India"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                  Visibility
                </label>
                <select
                  value={prefVisibility}
                  onChange={(e) => setPrefVisibility(e.target.value as 'public' | 'private')}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                >
                  <option value="public">Public (Visible on Leaderboard)</option>
                  <option value="private">Private (Hidden from Leaderboard)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPrefs}
                className="liquid-btn px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold"
              >
                {savingPrefs ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
