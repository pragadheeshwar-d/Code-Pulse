import React, { useState } from 'react';
import { Copy, Check, RefreshCw, Trophy, Award, ExternalLink } from 'lucide-react';
import {
  UserProfile,
  PlatformCardData,
  DashboardOverview,
  HeatmapDay,
  DifficultyData,
  TopicData,
  ChartPoint,
  ContestRecord
} from '../types';
import { LoginStreakState } from '../utils/loginStreak';
import { CreativeToggle } from '../components/CreativeToggle';
import { CodePulseCard } from '../components/CodePulseCard';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { DifficultyChart } from '../components/DifficultyChart';
import { TopicList } from '../components/TopicList';
import { ProblemsChart } from '../components/ProblemsChart';
import { useToast } from '../components/Toast';

interface ProfilePageProps {
  user: UserProfile | null;
  platforms: PlatformCardData[];
  overview: DashboardOverview | null;
  activityData: HeatmapDay[];
  selectedPlatform: string;
  onSelectPlatform: (p: string) => void;
  difficultyData: DifficultyData;
  topicsData: TopicData[];
  chartData: ChartPoint[];
  period: string;
  onPeriodChange: (p: string) => void;
  contests: ContestRecord[];
  loginStreak: LoginStreakState;
  onRefresh: () => void;
  isSyncing: boolean;
}

export function deriveUsernameHandle(user: UserProfile | null): string {
  if (user?.name) {
    const slug = user.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }
  if (user?.email) {
    return user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  }
  return 'developer';
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  platforms,
  overview,
  activityData,
  selectedPlatform,
  onSelectPlatform,
  difficultyData,
  topicsData,
  chartData,
  period,
  onPeriodChange,
  contests,
  loginStreak,
  onRefresh,
  isSyncing
}) => {
  const { success } = useToast();
  const handle = deriveUsernameHandle(user);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://codepulse.dev';
  const profileUrl = `${origin}/@${handle}`;

  const [isPublic, setIsPublic] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('codepulse_public_profile') !== 'false';
    } catch {
      return true;
    }
  });
  const [copied, setCopied] = useState(false);

  const anyConnected = platforms.some(p => p.connected);
  const totalSolved =
    overview?.total_problems ?? platforms.reduce((sum, p) => sum + (p.stats?.total_solved || 0), 0);
  const activeDays =
    overview?.active_days ?? Math.max(0, ...platforms.map(p => p.stats?.active_days || 0));

  const copyProfileUrl = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      success('Shareable link copied', `/@${handle}`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const awards = [
    { label: 'Daily Pulse', earned: loginStreak.currentStreak >= 1, detail: 'Active daily check-in' },
    { label: '7-Day Momentum', earned: loginStreak.bestStreak >= 7, detail: '7+ consecutive days' },
    { label: 'Century Solver', earned: totalSolved >= 100, detail: '100+ problems solved' },
    { label: 'Contest Competitor', earned: contests.length >= 1, detail: 'Contest history synced' }
  ];

  return (
    <div className="space-y-6 animate-liquid-reveal">
      {/* 1. Unique Shareable Profile Link & Public Controls */}
      <div className="glass-panel rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)] font-semibold">
              Unique Profile Link
            </span>
            <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-mono text-[var(--text)]">
              /@{handle}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <code className="text-xs font-mono text-[var(--muted)] truncate max-w-md">
              {profileUrl}
            </code>
            <button
              type="button"
              onClick={copyProfileUrl}
              data-testid="copy-profile-link"
              className="liquid-btn glass-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--text)] inline-flex items-center gap-1"
            >
              {copied ? <Check className="w-3 h-3 text-[var(--neon-emerald)]" /> : <Copy className="w-3 h-3 text-[var(--accent)]" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <a
              href={`/@${handle}`}
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState({}, '', `/@${handle}`);
              }}
              className="liquid-btn glass-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>View /@{handle}</span>
            </a>
          </div>
        </div>

        <div className="flex items-center gap-4 flex-wrap shrink-0">
          <div className="w-48">
            <CreativeToggle
              size="sm"
              checked={isPublic}
              onChange={(val) => {
                setIsPublic(val);
                try { window.localStorage.setItem('codepulse_public_profile', String(val)); } catch {}
              }}
              label="Public Profile"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Shareable CodePulse Card */}
      <CodePulseCard
        user={user}
        handle={handle}
        profileUrl={profileUrl}
        totalSolved={totalSolved}
        activeDays={activeDays}
        loginStreak={loginStreak.currentStreak}
        bestStreak={loginStreak.bestStreak}
        platforms={platforms}
      />

      {/* 3. Submission Heatmap */}
      <ActivityHeatmap
        activityData={activityData}
        selectedPlatform={selectedPlatform}
        onSelectPlatform={onSelectPlatform}
      />

      {/* 4. Trajectory & Difficulty / Topics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <ProblemsChart
            data={chartData}
            period={period}
            onPeriodChange={onPeriodChange}
            hasConnectedPlatforms={anyConnected}
          />
        </div>
        <div className="lg:col-span-1 space-y-5">
          <DifficultyChart data={difficultyData} />
        </div>
      </div>

      {/* 5. Topic Coverage, Contest Breakdown & Awards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TopicList topics={topicsData} />

        <div className="space-y-5">
          {/* Contest Attendance & Rankings */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[var(--warm)]" />
                <h3 className="text-sm font-semibold text-[var(--text)]">Contest Breakdown</h3>
              </div>
              <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-mono text-[var(--muted)]">
                {contests.length} attended
              </span>
            </div>
            {contests.length > 0 ? (
              <div className="space-y-2">
                {contests.slice(0, 4).map((c, idx) => (
                  <div
                    key={c.id || idx}
                    className="glass-pill rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text)] truncate">{c.name}</div>
                      <div className="text-[11px] font-mono text-[var(--muted)] capitalize">
                        {c.platform} · Rank #{c.rank ?? '—'}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        (c.rating_change || 0) >= 0 ? 'text-[var(--neon-emerald)]' : 'text-[var(--danger)]'
                      }`}
                    >
                      {(c.rating_change || 0) >= 0 ? `+${c.rating_change || 0}` : c.rating_change}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)] py-3">
                Connect a competitive programming handle to display contest attendance and rating deltas.
              </p>
            )}
          </div>

          {/* Awards & Milestones */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[var(--accent)]" />
              <h3 className="text-sm font-semibold text-[var(--text)]">Awards &amp; Badges</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {awards.map(a => (
                <div
                  key={a.label}
                  className={`rounded-xl p-3 border transition-all ${
                    a.earned
                      ? 'bg-[var(--accent-muted)] border-[var(--accent)]/35 text-[var(--text)]'
                      : 'bg-[var(--glass-pill-bg)] border-[var(--border)] text-[var(--muted)] opacity-70'
                  }`}
                >
                  <div className="text-xs font-semibold">{a.label}</div>
                  <div className="text-[11px] mt-0.5 opacity-80">{a.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
