import React from 'react';
import { RefreshCw, Menu, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import { UserProfile } from '../types';
import { Logo } from './Logo';
import { NavItem } from './Sidebar';

interface HeaderProps {
  user?: UserProfile | null;
  lastSyncedText: string;
  isSyncing: boolean;
  syncError?: string | null;
  onSync: () => void;
  onOpenMobileMenu?: () => void;
  onOpenProfile?: () => void;
  onOpenCommandPalette?: () => void;
  currentTab?: NavItem;
  variant?: 'all' | 'mobile' | 'desktop';
}

export const Header: React.FC<HeaderProps> = ({
  user,
  lastSyncedText,
  isSyncing,
  syncError,
  onSync,
  onOpenMobileMenu,
  onOpenProfile,
  onOpenCommandPalette,
  currentTab = 'dashboard',
  variant = 'all'
}) => {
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
          title: 'Settings',
          subtitle: 'Preferences, automated sync intervals, and telemetry logs'
        };
      case 'practice-recommendations':
        return {
          title: 'Smart Recommendations',
          subtitle: 'Personalized next-problem suggestions based on your coding history'
        };
      case 'practice-patterns':
        return {
          title: 'DSA Patterns',
          subtitle: '30 structured algorithmic patterns from beginner to advanced'
        };
      case 'practice-interview':
        return {
          title: 'Interview Preparation',
          subtitle: 'Company-focused collections for product, service, and startup interviews'
        };
      case 'practice-sets':
        return {
          title: 'Problem Sets',
          subtitle: 'Curated sheets and 30/60/90-day structured preparation roadmaps'
        };
      case 'practice-problems':
        return {
          title: 'All Problems',
          subtitle: 'Unified multi-platform problem library across 7 coding platforms'
        };
      case 'dashboard':
      default:
        return {
          title: 'Dashboard',
          subtitle: 'Unified competitive programming intelligence across all platforms'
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
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_#00F0FF] shrink-0" />
        <span>Synced {lastSyncedText}</span>
      </span>
    );
  };

  return (
    <>
      {/* 1. Mobile Top Bar (< lg) */}
      {variant !== 'desktop' && (
        <header className="sticky top-0 z-30 lg:hidden bg-[rgba(10,12,28,0.68)] backdrop-blur-2xl border-b border-white/10 px-3 xs:px-4 py-2.5 safe-top flex items-center justify-between shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
          <div className="flex items-center gap-2 xs:gap-2.5 min-w-0">
            <button
              onClick={onOpenMobileMenu}
              aria-label="Open Navigation Menu"
              className="liquid-btn p-1.5 -ml-1 rounded-xl text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/10 transition min-w-[38px] min-h-[38px] flex items-center justify-center active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            >
              <Menu className="w-5 h-5 text-[var(--text)]" />
            </button>
            <Logo size="sm" showVersion={false} showSubtitle={false} />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={onOpenCommandPalette}
              aria-label="Open Command Palette"
              className="liquid-btn p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[var(--muted)] transition min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              onClick={onSync}
              disabled={isSyncing}
              aria-label="Sync all platform accounts"
              className="liquid-btn p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[var(--accent)] transition min-w-[36px] min-h-[36px] flex items-center justify-center disabled:opacity-60"
              title={isSyncing ? 'Syncing...' : `Last synced: ${lastSyncedText}`}
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onOpenProfile}
              aria-label="Profile and Settings"
              className="w-8 h-8 rounded-full bg-gradient-to-br from-[#00F0FF] to-[#8A2BE2] text-[#050612] flex items-center justify-center font-bold text-xs shadow-[0_0_14px_rgba(0,240,255,0.4)] font-mono"
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')}
            </button>
          </div>
        </header>
      )}

      {/* 2. Desktop Page Header Banner */}
      {variant !== 'mobile' && (
        <div className="glass-panel rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-5 w-full">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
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
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Command Palette Trigger */}
            <button
              onClick={onOpenCommandPalette}
              className="liquid-btn hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 hover:border-[#00F0FF]/35 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-all min-h-[34px]"
            >
              <Search className="w-3.5 h-3.5 text-[#00F0FF]" />
              <span>Search...</span>
              <kbd className="text-[10px]">⌘K</kbd>
            </button>

            {/* Sync Now button */}
            <button
              onClick={onSync}
              disabled={isSyncing}
              className="liquid-btn flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00F0FF]/15 to-[#8A2BE2]/15 hover:from-[#00F0FF]/25 hover:to-[#8A2BE2]/25 border border-[#00F0FF]/30 text-xs font-medium text-[var(--text)] transition-all min-h-[34px] disabled:opacity-50 shadow-[0_0_16px_rgba(0,240,255,0.12)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>

            {/* User Avatar */}
            <button
              onClick={onOpenProfile}
              aria-label="Profile and Settings"
              className="liquid-btn w-8 h-8 rounded-full bg-gradient-to-br from-[#00F0FF] to-[#8A2BE2] text-[#050612] flex items-center justify-center font-bold text-xs shadow-[0_0_16px_rgba(0,240,255,0.45)] hover:scale-105 transition font-mono"
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
