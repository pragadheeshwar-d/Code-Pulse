import React, { useEffect, useState } from 'react';
import { RefreshCw, Menu, Search, AlertCircle, Flame } from 'lucide-react';
import { UserProfile } from '../types';
import type { SyncEligibility } from '../services/api';
import { Logo } from './Logo';
import { NavItem } from './Sidebar';
import { ThemeToggle } from './ThemeToggle';
import { getStoredAvatar, subscribeAvatarChange } from '../utils/avatarStorage';

interface HeaderProps {
  user?: UserProfile | null;
  lastSyncedText: string;
  isSyncing: boolean;
  syncError?: string | null;
  syncEligibility?: SyncEligibility | null;
  loginStreak?: number;
  onSync: () => void;
  onRefreshEligibility?: () => void;
  onOpenMobileMenu?: () => void;
  onOpenProfile?: () => void;
  onOpenCommandPalette?: () => void;
  currentTab?: NavItem;
  variant?: 'all' | 'mobile' | 'desktop';
}

function formatCountdown(nextEligibleAt: string | null, nowMs: number): string | null {
  if (!nextEligibleAt) return null;
  const diffMs = new Date(nextEligibleAt).getTime() - nowMs;
  if (diffMs <= 0) return null;
  const mins = Math.ceil(diffMs / 60000);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  }
  return `${mins}m`;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  lastSyncedText,
  isSyncing,
  syncError,
  syncEligibility,
  loginStreak = 0,
  onSync,
  onRefreshEligibility,
  onOpenMobileMenu,
  onOpenProfile,
  onOpenCommandPalette,
  currentTab = 'dashboard',
  variant = 'all'
}) => {
  const userKey = user?.email || user?.id;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => getStoredAvatar(userKey));
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setAvatarUrl(getStoredAvatar(userKey));
    return subscribeAvatarChange(() => setAvatarUrl(getStoredAvatar(userKey)));
  }, [userKey]);

  useEffect(() => {
    if (!syncEligibility?.nextEligibleAt) return;
    const timer = setInterval(() => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      if (new Date(syncEligibility.nextEligibleAt!).getTime() <= nextNow) {
        onRefreshEligibility?.();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [syncEligibility?.nextEligibleAt, onRefreshEligibility]);

  const cooldownLabel = syncEligibility?.nextEligibleAt ? formatCountdown(syncEligibility.nextEligibleAt, nowMs) : null;
  const syncDisabled = isSyncing || Boolean(syncEligibility && !syncEligibility.eligible);
  const syncButtonTitle = syncEligibility && !syncEligibility.eligible
    ? syncEligibility.reason === 'COOLDOWN_ACTIVE'
      ? `Cooldown active — next sync in ${cooldownLabel || 'a moment'} (${syncEligibility.remainingDailyQuota}/${syncEligibility.dailyQuotaLimit} left today)`
      : syncEligibility.reason === 'DAILY_QUOTA_EXHAUSTED'
      ? `Daily quota exhausted (0/${syncEligibility.dailyQuotaLimit} remaining)`
      : syncEligibility.reason === 'NO_VERIFIED_PLATFORMS'
      ? 'Connect and verify at least one platform to sync'
      : syncEligibility.reason === 'SYNC_ALREADY_RUNNING'
      ? 'Synchronization already in progress'
      : 'Synchronization temporarily unavailable'
    : syncEligibility && syncEligibility.dailyQuotaLimit > 0
    ? `Sync Now (${syncEligibility.remainingDailyQuota} of ${syncEligibility.dailyQuotaLimit} daily syncs remaining)`
    : 'Sync Now';
  const getTabHeaderInfo = (tab: NavItem) => {
    switch (tab) {
      case 'platforms':
        return {
          title: 'Platforms',
          subtitle: 'Manage connected competitive programming profiles and accounts'
        };
      case 'problems':
        return {
          title: 'Problems Library',
          subtitle: 'Search, filter, and inspect verified problem solves'
        };
      case 'goals':
        return {
          title: 'Goals & Targets',
          subtitle: 'Milestones, daily solving targets, and rating progression'
        };
      case 'analytics':
        return {
          title: 'Analytics & Trends',
          subtitle: 'Skill distribution, topic depth, and rating trajectory'
        };
      case 'contests':
        return {
          title: 'Contest History',
          subtitle: 'Verified participation, ranks, and rating delta logs'
        };
      case 'activity':
        return {
          title: 'Activity Timeline',
          subtitle: 'Chronological submission heatmap and daily solve logs'
        };
      case 'github':
        return {
          title: 'GitHub Activity',
          subtitle: 'Public repository telemetry and commit history'
        };
      case 'settings':
        return {
          title: 'Profile Settings',
          subtitle: 'Manage your developer identity, account and preferences'
        };
      case 'profile':
        return {
          title: 'Public Profile',
          subtitle: 'Shareable developer identity, unified stats, and contest breakdown'
        };
      case 'leaderboard':
        return {
          title: 'Leaderboard',
          subtitle: 'Compete. Improve. Achieve.'
        };
      case 'card':
        return {
          title: '#CodePulseCard',
          subtitle: 'Export and share your liquid-glass developer profile card'
        };
      case 'assignments':
        return {
          title: 'Assignments',
          subtitle: 'Institutional coding challenges assigned by your Professors'
        };
      case 'campus-dashboard':
        return {
          title: 'Campus Workspace',
          subtitle: 'Your enrolled institution, batch membership, and academic progress'
        };
      case 'campus-leaderboard':
        return {
          title: 'Campus Leaderboard',
          subtitle: 'Verified institutional rankings scoped to your college'
        };
      case 'admin-health':
        return {
          title: 'System Health & Catalog',
          subtitle: 'Platform problem catalog synchronization, logs, and system metrics'
        };
      case 'prof-overview':
        return {
          title: 'Professor Overview',
          subtitle: 'Institutional student coding velocity, cohorts, and assignment progress'
        };
      case 'prof-students':
        return {
          title: 'Student Management',
          subtitle: 'Search, filter, and inspect student coding profiles & streaks'
        };
      case 'prof-batches':
        return {
          title: 'Batch Management',
          subtitle: 'Organize students into cohorts and compare batch performance'
        };
      case 'prof-assignments':
        return {
          title: 'Problem Assignment',
          subtitle: 'Assign verified platform problems and track completion'
        };
      case 'prof-analytics':
        return {
          title: 'Performance Analytics',
          subtitle: 'Institution, batch, and student coding metrics'
        };
      case 'prof-leaderboard':
        return {
          title: 'Institution Leaderboard',
          subtitle: 'Verified rankings across departments, batches, and assignments'
        };
      case 'prof-reports':
        return {
          title: 'Reports',
          subtitle: 'Generate and export CSV or PDF institutional reports'
        };
      case 'prof-settings':
        return {
          title: 'Professor Settings',
          subtitle: 'Manage your faculty profile and institutional affiliation'
        };
      case 'admin-institutions':
        return {
          title: 'Institutions & Roles',
          subtitle: 'Super Admin control plane for institutions, professors, and audit logs'
        };
      case 'dashboard':
      default:
        return {
          title: 'Dashboard',
          subtitle: 'Your coding progress, streaks, and ratings in one place.'
        };
    }
  };

  const info = getTabHeaderInfo(currentTab);

  const renderSyncBadge = () => {
    if (isSyncing) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--warm-muted)] text-[var(--warm)] border border-[var(--warm)]/20 text-[11px] font-mono">
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
          <span>Syncing platforms...</span>
        </span>
      );
    }

    if (syncError) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--danger-muted)] text-[var(--danger)] border border-[var(--danger)]/20 text-[11px] font-mono">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>Sync needs attention</span>
        </span>
      );
    }

    return (
      <span className="glass-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[var(--muted)] text-[11px] font-mono">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)] shrink-0" />
        <span>Synced {lastSyncedText}</span>
      </span>
    );
  };

  return (
    <>
      {/* 1. Mobile Top Bar (< lg) */}
      {variant !== 'desktop' && (
        <header className="sticky top-0 z-30 lg:hidden header-glass border-b px-3 xs:px-4 py-2.5 safe-top flex items-center justify-between shadow-[0_8px_24px_rgba(0,0,0,0.2)]">
          <div className="flex items-center gap-2 xs:gap-2.5 min-w-0">
            <button
              onClick={onOpenMobileMenu}
              aria-label="Open Navigation Menu"
              className="liquid-btn p-1.5 -ml-1 rounded-xl text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition min-w-[38px] min-h-[38px] flex items-center justify-center active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            >
              <Menu className="w-5 h-5 text-[var(--text)]" />
            </button>
            <Logo size="sm" showVersion={false} showSubtitle={false} />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle compact />

            <button
              onClick={onOpenCommandPalette}
              aria-label="Open Command Palette"
              className="liquid-btn glass-pill p-2 rounded-xl text-[var(--muted)] hover:text-[var(--text)] transition min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              onClick={onSync}
              disabled={isSyncing}
              aria-label="Sync all platform accounts"
              className="liquid-btn glass-pill p-2 rounded-xl text-[var(--accent)] transition min-w-[36px] min-h-[36px] flex items-center justify-center disabled:opacity-60"
              title={isSyncing ? 'Syncing...' : `Last synced: ${lastSyncedText}`}
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onOpenProfile}
              aria-label="Profile and Settings"
              className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-bold text-xs shadow-sm font-mono"
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile avatar" className="w-full h-full object-cover" />
              ) : (
                user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')
              )}
            </button>
          </div>
        </header>
      )}

      {/* 2. Desktop Page Header Banner (Sticky Top) */}
      {variant !== 'mobile' && (
        <div className="sticky top-3 z-30 glass-panel rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-5 w-full shadow-[0_12px_32px_rgba(15,23,42,0.08)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight font-sans glow-text-cyan">
                {info.title}
              </h1>
              {renderSyncBadge()}
            </div>
            <p className="text-xs text-[var(--muted)] mt-1">
              {info.subtitle}
            </p>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Larger Top-Right Streak Fire Icon */}
            {loginStreak > 0 && (
              <span
                data-testid="header-login-streak"
                role="status"
                className="glass-pill inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--warm)] shadow-sm"
                title={`${loginStreak}d login streak`}
                aria-label={`${loginStreak} day login streak`}
              >
                <Flame className="w-5 h-5 text-[var(--warm)] stroke-[2.25]" />
              </span>
            )}

            {/* Dark / Light Theme Switcher */}
            <ThemeToggle />

            {/* Command Palette Trigger */}
            <button
              onClick={onOpenCommandPalette}
              className="liquid-btn glass-pill hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/40 transition-all min-h-[34px]"
            >
              <Search className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Quick jump...</span>
              <kbd className="text-[10px]">
                {typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘K' : 'Ctrl+K'}
              </kbd>
            </button>

            {/* Sync Now button */}
            <button
              onClick={onSync}
              disabled={syncDisabled}
              title={syncButtonTitle}
              aria-label={syncButtonTitle}
              className="liquid-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00F0FF]/15 to-[#7C3AED]/15 hover:from-[#00F0FF]/25 hover:to-[#7C3AED]/25 border border-[var(--accent)]/35 text-xs font-medium text-[var(--text)] transition-all min-h-[34px] disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_16px_rgba(0,240,255,0.12)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isSyncing ? 'animate-spin' : ''}`} />
              <span>
                {isSyncing
                  ? 'Syncing...'
                  : cooldownLabel && syncEligibility?.reason === 'COOLDOWN_ACTIVE'
                  ? `Next in ${cooldownLabel}`
                  : 'Sync Now'}
              </span>
              {syncEligibility && syncEligibility.dailyQuotaLimit > 0 && (
                <span className="hidden md:inline text-[10px] font-mono text-[var(--muted)] ml-0.5">
                  ({syncEligibility.remainingDailyQuota}/{syncEligibility.dailyQuotaLimit})
                </span>
              )}
            </button>

            {/* User Avatar */}
            <button
              onClick={onOpenProfile}
              aria-label="Profile and Settings"
              className="liquid-btn w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-bold text-xs shadow-sm hover:scale-105 transition font-mono"
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile avatar" className="w-full h-full object-cover" />
              ) : (
                user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
