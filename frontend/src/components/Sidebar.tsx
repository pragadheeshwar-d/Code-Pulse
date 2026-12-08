import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileCode2,
  Target,
  Calendar,
  BarChart3,
  Trophy,
  Layers,
  GitBranch,
  Settings,
  LogOut,
  LogIn,
  Search,
  X,
  Rocket,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Grid3X3,
  Briefcase,
  BookOpen,
  Library
} from 'lucide-react';
import { UserProfile, PlatformCardData } from '../types';
import { getAuthToken } from '../services/api';
import { Logo } from './Logo';

export type NavItem =
  | 'dashboard'
  | 'platforms'
  | 'problems'
  | 'analytics'
  | 'goals'
  | 'contests'
  | 'activity'
  | 'github'
  | 'settings'
  | 'practice-recommendations'
  | 'practice-patterns'
  | 'practice-interview'
  | 'practice-sets'
  | 'practice-problems';

interface NavSection {
  title: string;
  items: { id: NavItem; label: string; icon: React.ElementType }[];
}

interface SidebarProps {
  currentTab: NavItem;
  onTabChange: (tab: NavItem) => void;
  user?: UserProfile | null;
  platforms?: PlatformCardData[];
  lastSyncedText: string;
  isSyncing?: boolean;
  onOpenAuth?: () => void;
  onLogout?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenCommandPalette?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  user,
  platforms = [],
  lastSyncedText,
  isSyncing = false,
  onOpenAuth,
  onLogout,
  isMobileOpen = false,
  onCloseMobile,
  onOpenCommandPalette
}) => {
  const isLoggedIn = !!user || !!getAuthToken();
  const connectedPlatforms = platforms.filter(p => p.connected);
  const isPracticeActive = currentTab.startsWith('practice-');
  const [practiceExpanded, setPracticeExpanded] = useState<boolean>(true);

  useEffect(() => {
    if (isPracticeActive) {
      setPracticeExpanded(true);
    }
  }, [isPracticeActive]);

  const practiceSubItems: { id: NavItem; label: string; icon: React.ElementType }[] = [
    { id: 'practice-recommendations', label: 'Smart Recommendations', icon: Sparkles },
    { id: 'practice-patterns', label: 'DSA Patterns', icon: Grid3X3 },
    { id: 'practice-interview', label: 'Interview Preparation', icon: Briefcase },
    { id: 'practice-sets', label: 'Problem Sets', icon: BookOpen },
    { id: 'practice-problems', label: 'All Problems', icon: Library }
  ];

  const sections: NavSection[] = [
    {
      title: 'WORKSPACE',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'problems', label: 'Problems', icon: FileCode2 },
        { id: 'goals', label: 'Goals', icon: Target },
        { id: 'activity', label: 'Activity', icon: Calendar }
      ]
    },
    {
      title: 'INSIGHTS',
      items: [
        { id: 'analytics', label: 'Analytics', icon: BarChart3 },
        { id: 'contests', label: 'Contests', icon: Trophy }
      ]
    },
    {
      title: 'CONNECTED',
      items: [
        { id: 'platforms', label: 'Platforms', icon: Layers },
        { id: 'github', label: 'GitHub', icon: GitBranch }
      ]
    }
  ];

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileOpen && onCloseMobile) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileOpen]);

  const handleNavClick = (id: NavItem) => {
    onTabChange(id);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const renderContent = (isMobile: boolean = false) => (
    <div className="flex flex-col justify-between h-full w-full max-w-full bg-[rgba(10,12,28,0.58)] backdrop-blur-2xl border-r border-white/10 shadow-[4px_0_32px_rgba(0,0,0,0.45)] text-[var(--text)] select-none overflow-hidden">
      {/* Top Brand & Search Header */}
      <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between shrink-0 bg-white/[0.02]">
          <Logo size="md" showVersion={true} showSubtitle={true} />

          {/* Close button for mobile drawer */}
          {isMobile && onCloseMobile && (
            <button
              onClick={onCloseMobile}
              aria-label="Close navigation drawer"
              className="liquid-btn p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/10 transition min-w-[36px] min-h-[36px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Quick Search / Command Palette shortcut trigger */}
        <div className="p-3 pb-1 shrink-0">
          <button
            onClick={() => {
              if (onOpenCommandPalette) onOpenCommandPalette();
              if (onCloseMobile) onCloseMobile();
            }}
            className="liquid-btn w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 hover:border-[#00F0FF]/35 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-all shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[#00F0FF] shrink-0" />
              <span className="truncate">Search or jump to...</span>
            </div>
            <kbd className="text-[10px] shrink-0 font-mono">⌘K</kbd>
          </button>
        </div>

        {/* Scrollable Navigation Sections */}
        <div className="p-3 space-y-4 overflow-y-auto flex-1 min-h-0">
          {sections.map(section => (
            <React.Fragment key={section.title}>
              <div className="space-y-1">
                <span className="px-2.5 text-[10px] font-mono font-semibold text-[var(--muted)] tracking-wider block">
                  {section.title}
                </span>
                <nav className="space-y-0.5">
                  {section.items.map(item => {
                    const Icon = item.icon;
                    const isActive = currentTab === item.id;
                    const isPlatformsItem = item.id === 'platforms';
                    return (
                      <div key={item.id} className="space-y-0.5">
                        <button
                          onClick={() => handleNavClick(item.id)}
                          className={`liquid-btn w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                            isActive
                              ? 'bg-gradient-to-r from-[#00F0FF]/18 via-[#8A2BE2]/15 to-transparent text-[var(--text)] font-semibold border border-[#00F0FF]/35 shadow-[0_0_20px_rgba(0,240,255,0.14)]'
                              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/[0.06] border border-transparent'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 transition-colors ${
                              isActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                          {isPlatformsItem && connectedPlatforms.length > 0 && (
                            <span className="ml-auto px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/30">
                              {connectedPlatforms.length}
                            </span>
                          )}
                          {isActive && !isPlatformsItem && (
                            <span className="ml-auto w-1 h-3 rounded-full bg-[var(--accent)] shrink-0" />
                          )}
                        </button>

                        {/* Display connected platforms handles underneath Platforms item */}
                        {isPlatformsItem && connectedPlatforms.length > 0 && (
                          <div className="pl-6 pr-2 py-0.5 space-y-0.5">
                            {connectedPlatforms.map(cp => (
                              <div
                                key={cp.platform}
                                onClick={() => handleNavClick('platforms')}
                                className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)] transition cursor-pointer px-1 py-0.5 rounded hover:bg-[var(--surface)]"
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      cp.is_verified ? 'bg-[var(--accent)] animate-pulse' : 'bg-[var(--warm)]'
                                    }`}
                                    title={cp.is_verified ? 'Ownership Verified' : 'Ownership Unverified'}
                                  />
                                  <span className="capitalize text-[10px] text-[var(--muted)]">{cp.platform}:</span>
                                </span>
                                <span
                                  className={`truncate font-medium text-[10px] max-w-[95px] ${
                                    cp.is_verified ? 'text-[var(--accent)]' : 'text-[var(--warm)]'
                                  }`}
                                >
                                  @{cp.username}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </div>

              {/* Expandable Practice Hub directly below Contests (INSIGHTS) and above CONNECTED */}
              {section.title === 'INSIGHTS' && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setPracticeExpanded(prev => !prev)}
                    aria-expanded={practiceExpanded}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                      isPracticeActive
                        ? 'text-[var(--text)] font-semibold bg-[var(--surface)]/70'
                        : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    <Rocket
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isPracticeActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                      }`}
                    />
                    <span className="truncate">Practice Hub</span>
                    <span className="ml-auto text-[var(--muted)] shrink-0">
                      {practiceExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>

                  {practiceExpanded && (
                    <nav className="pl-3 space-y-0.5 border-l border-[var(--border-subtle)] ml-4">
                      {practiceSubItems.map(sub => {
                        const SubIcon = sub.icon;
                        const isSubActive = currentTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            onClick={() => handleNavClick(sub.id)}
                            className={`liquid-btn w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                              isSubActive
                                ? 'bg-gradient-to-r from-[#00F0FF]/18 via-[#8A2BE2]/15 to-transparent text-[var(--text)] font-semibold border border-[#00F0FF]/35 shadow-[0_0_16px_rgba(0,240,255,0.12)]'
                                : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/[0.06] border border-transparent'
                            }`}
                          >
                            <SubIcon
                              className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                isSubActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                              }`}
                            />
                            <span className="truncate">{sub.label}</span>
                            {isSubActive && (
                              <span className="ml-auto w-1 h-3 rounded-full bg-[var(--accent)] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </nav>
                  )}
                </div>
              )}
            </React.Fragment>
          ))}

          {/* Settings Nav Item */}
          <div className="pt-2 border-t border-white/10">
            <button
              onClick={() => handleNavClick('settings')}
              className={`liquid-btn w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                currentTab === 'settings'
                  ? 'bg-gradient-to-r from-[#00F0FF]/18 via-[#8A2BE2]/15 to-transparent text-[var(--text)] font-semibold border border-[#00F0FF]/35 shadow-[0_0_16px_rgba(0,240,255,0.12)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <Settings
                className={`w-4 h-4 shrink-0 ${
                  currentTab === 'settings' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                }`}
              />
              <span className="truncate">Settings</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom User Profile Section */}
      <div className="p-3 border-t border-white/10 space-y-2 bg-white/[0.02] backdrop-blur-xl shrink-0">
        {/* User Session Row */}
        <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.05] border border-white/10 gap-2 shadow-inner">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00F0FF] to-[#8A2BE2] text-[#050612] flex items-center justify-center font-bold text-xs shrink-0 font-mono shadow-[0_0_12px_rgba(0,240,255,0.4)]">
              {user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')}
            </div>
            <div className="flex flex-col text-left min-w-0 flex-1">
              <span className="text-xs font-medium text-[var(--text)] truncate leading-tight">
                {user?.name || (user?.email ? user.email.split('@')[0] : 'Developer')}
              </span>
              <span className="text-[10px] text-[var(--muted)] truncate font-mono" title={user?.email || ''}>
                {user?.email || (isLoggedIn ? 'Active Session' : 'Offline')}
              </span>
            </div>
          </div>

          {isLoggedIn ? (
            <button
              onClick={() => {
                if (onLogout) onLogout();
                if (onCloseMobile) onCloseMobile();
              }}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-muted)] transition shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--danger)]"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={() => {
                if (onOpenAuth) onOpenAuth();
                if (onCloseMobile) onCloseMobile();
              }}
              title="Sign In"
              aria-label="Sign In"
              className="px-2 py-1 rounded bg-[var(--primary)] text-[var(--on-primary)] text-[10px] font-semibold transition shrink-0 flex items-center gap-1 hover:opacity-90"
            >
              <LogIn className="w-3 h-3" />
              <span>Login</span>
            </button>
          )}
        </div>

        {/* Truthful Sync Status */}
        <div className="px-1 flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isSyncing ? 'bg-[var(--warm)] animate-ping' : 'bg-[var(--accent)]'
              }`}
            />
            <span className={isSyncing ? 'text-[var(--warm)]' : 'text-[var(--accent)]'}>
              {isSyncing ? 'Syncing...' : 'Synced'}
            </span>
          </div>
          <span>{lastSyncedText}</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-[260px] min-w-[260px] xl:w-[280px] xl:min-w-[280px] shrink-0 h-full overflow-hidden z-20">
        {renderContent(false)}
      </aside>

      {/* 2. Mobile Navigation Drawer & Backdrop */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop overlay */}
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity duration-300"
            aria-hidden="true"
          />

          {/* Slide-in Drawer */}
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation Menu"
            className="fixed top-0 bottom-0 left-0 w-72 max-w-[85vw] z-50 flex flex-col justify-between shadow-2xl safe-bottom transform transition-transform duration-300 ease-out translate-x-0"
          >
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
