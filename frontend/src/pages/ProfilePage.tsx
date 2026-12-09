import React, { useEffect, useRef, useState } from 'react';
import { getStoredAvatar, setStoredAvatar, subscribeAvatarChange } from '../utils/avatarStorage';
import {
  Copy,
  Check,
  RefreshCw,
  Trophy,
  Award,
  ExternalLink,
  Sparkles,
  Code2,
  Calendar,
  Flame,
  ArrowRight,
  Layers,
  Camera
} from 'lucide-react';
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
import { PlatformIcon } from '../components/PlatformIcon';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { DifficultyChart } from '../components/DifficultyChart';
import { TopicList } from '../components/TopicList';
import { ProblemsChart } from '../components/ProblemsChart';
import { AntigravityCard } from '../components/AntigravityCard';
import { useToast } from '../components/Toast';
import { api } from '../services/api';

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
  onOpenCardView: () => void;
  onConnectPlatform?: () => void;
  isOwner?: boolean;
  handleOverride?: string;
  initialIsPublic?: boolean;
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
  isSyncing,
  onOpenCardView,
  onConnectPlatform,
  isOwner = true,
  handleOverride,
  initialIsPublic
}) => {
  const { success, error: toastError } = useToast();
  const handle = handleOverride || deriveUsernameHandle(user);
  const displayName = user?.name || (handleOverride ? handleOverride : 'CodePulse Developer');
  const userKey = user?.email || user?.id || handle;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() =>
    isOwner ? (getStoredAvatar(userKey) || user?.image || null) : (user?.image || null)
  );
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
    if (!isOwner) {
      setAvatarUrl(user?.image || null);
      return;
    }
    const stored = getStoredAvatar(userKey);
    const resolved = stored || user?.image || null;
    setAvatarUrl(resolved);
    if (stored && !user?.image) {
      api.updateProfile({ image: stored }).catch(() => {});
    }
    return subscribeAvatarChange(() => {
      setAvatarLoadError(false);
      setAvatarUrl(getStoredAvatar(userKey) || user?.image || null);
    });
  }, [userKey, isOwner, user?.image]);

  const handleDirectAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toastError('Invalid file', 'Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toastError('File too large', 'Please choose an image under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarLoadError(false);
        setAvatarUrl(reader.result);
        setStoredAvatar(userKey, reader.result);
        api.updateProfile({ image: reader.result }).catch(() => {});
        success('Profile photo updated', 'Your avatar has been updated.');
      }
    };
    reader.readAsDataURL(file);
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://codepulse.dev';
  const profileUrl = `${origin}/@${handle}`;

  const [isPublic, setIsPublic] = useState<boolean>(() => {
    if (typeof initialIsPublic === 'boolean') return initialIsPublic;
    try {
      return window.localStorage.getItem('codepulse_public_profile') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof initialIsPublic === 'boolean') {
      setIsPublic(initialIsPublic);
    }
  }, [initialIsPublic]);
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
      // Ignore clipboard errors
    }
  };

  const awards = [
    { label: 'Daily Pulse', earned: loginStreak.currentStreak >= 1, detail: 'Active daily check-in' },
    { label: '7-Day Momentum', earned: loginStreak.bestStreak >= 7, detail: '7+ consecutive days' },
    { label: 'Century Solver', earned: totalSolved >= 100, detail: '100+ problems solved' },
    { label: 'Contest Competitor', earned: contests.length >= 1, detail: 'Contest history synced' }
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-liquid-reveal">
      {/* LEFT PROFILE PANEL */}
      <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
        <AntigravityCard floatIndex={1} glowTone="violet" className="p-6">
          <div className="space-y-5">
            {/* Avatar + Identity (with direct avatar upload for owner) */}
          <div className="flex items-center gap-4">
            <div className="relative shrink-0 group">
              {isOwner && (
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleDirectAvatarUpload}
                  className="hidden"
                  data-testid="profile-avatar-file-input"
                />
              )}
              <button
                type="button"
                disabled={!isOwner}
                onClick={() => isOwner && fileInputRef.current?.click()}
                data-testid="profile-avatar-upload-btn"
                title={isOwner ? 'Click to upload profile photo' : displayName}
                className={`w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-black text-2xl font-mono shadow-lg relative ${
                  isOwner ? 'cursor-pointer hover:opacity-95 transition' : 'cursor-default'
                }`}
              >
                {avatarUrl && !avatarLoadError ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    onError={() => setAvatarLoadError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  displayName.charAt(0).toUpperCase()
                )}
                {isOwner && (
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Camera className="w-5 h-5 text-white" />
                  </span>
                )}
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Change profile photo"
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-[var(--surface-solid)] border border-[var(--border)] shadow-sm flex items-center justify-center text-[var(--accent)] hover:scale-110 transition-transform"
                >
                  <Camera className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[var(--text)] tracking-tight truncate">
                {displayName}
              </h2>
              <p className="text-xs font-mono text-[var(--accent)] truncate">@{handle}</p>
              {user?.headline && (
                <p className="text-xs text-[var(--muted)] mt-1 line-clamp-2">
                  {user.headline}
                </p>
              )}
            </div>
          </div>

          {/* Primary CTA: Get your CodePulse Card */}
          <button
            type="button"
            onClick={onOpenCardView}
            data-testid="get-codepulse-card-btn"
            className="liquid-btn border-chase w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-bold shadow-md flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Get your CodePulse Card</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {/* Unique Shareable URL & Public Controls */}
          <div className="space-y-3 pt-4 border-t border-[var(--border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)]">
                Profile URL
              </span>
              <div className="flex items-center gap-1.5">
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
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn glass-pill p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)]"
                  title={`Open /@${handle} in new tab`}
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
            <code className="block text-[11px] font-mono text-[var(--muted)] bg-[var(--glass-pill-bg)] border border-[var(--border)] rounded-xl px-3 py-2 truncate">
              {profileUrl}
            </code>

            {isOwner && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex-1">
                  <CreativeToggle
                    size="sm"
                    checked={isPublic}
                    onChange={(val) => {
                      setIsPublic(val);
                      try { window.localStorage.setItem('codepulse_public_profile', String(val)); } catch {}
                      api.updateProfile({ is_public: val }).catch(() => {});
                    }}
                    label="Public Profile"
                  />
                </div>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isSyncing}
                  aria-label="Refresh profile stats"
                  className="liquid-btn glass-pill p-2 rounded-xl text-[var(--accent)] disabled:opacity-50"
                  title="Refresh stats"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}
          </div>

          {/* Connected Platforms List */}
          <div className="space-y-3 pt-4 border-t border-[var(--border)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Platforms</span>
              </span>
              {onConnectPlatform && (
                <button
                  type="button"
                  onClick={onConnectPlatform}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                >
                  + Link
                </button>
              )}
            </div>
            <div className="space-y-2">
              {platforms.map(p => (
                <div
                  key={p.platform}
                  className="glass-pill rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlatformIcon platform={p.platform} className="w-4 h-4 shrink-0" />
                    <span className="font-semibold text-[var(--text)] capitalize truncate">{p.platform}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)] truncate">
                    {p.connected && p.username ? `@${p.username}` : 'Not linked'}
                  </span>
                </div>
              ))}
            </div>
          </div>
          </div>
        </AntigravityCard>
      </aside>

      {/* RIGHT / MAIN STATS AREA */}
      <div className="lg:col-span-8 space-y-6">
        {/* Top Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Solved</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">{totalSolved}</div>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Calendar className="w-3.5 h-3.5 text-[var(--neon-violet)]" />
              <span>Active Days</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">{activeDays}</div>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Flame className="w-3.5 h-3.5 text-[var(--warm)]" />
              <span>Login Streak</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--warm)] mt-1 tabular-nums">{loginStreak.currentStreak}d</div>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Trophy className="w-3.5 h-3.5 text-[var(--neon-emerald)]" />
              <span>Contests</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">{contests.length}</div>
          </div>
        </div>

        {/* Submission Heatmap */}
        <ActivityHeatmap
          activityData={activityData}
          selectedPlatform={selectedPlatform}
          onSelectPlatform={onSelectPlatform}
        />

        {/* Rating Trajectory Chart */}
        <ProblemsChart
          data={chartData}
          period={period}
          onPeriodChange={onPeriodChange}
          hasConnectedPlatforms={anyConnected}
          onConnectClick={onConnectPlatform}
        />

        {/* Difficulty & Topic Depth */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <DifficultyChart data={difficultyData} />
          <TopicList topics={topicsData} />
        </div>

        {/* Contest Attendance & Awards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[var(--warm)]" />
                <h3 className="text-sm font-semibold text-[var(--text)]">Contest Rankings</h3>
              </div>
              <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-mono text-[var(--muted)]">
                {contests.length} total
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
                Link a competitive programming handle to view contest rankings and rating deltas.
              </p>
            )}
          </div>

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
