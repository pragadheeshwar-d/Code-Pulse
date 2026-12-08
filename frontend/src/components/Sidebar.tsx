import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  ChevronLeft,
  Sparkles,
  Grid3X3,
  Briefcase,
  BookOpen,
  Library,
  RefreshCw,
  HelpCircle,
  Flame,
  Sun,
  Moon
} from 'lucide-react';
import { UserProfile, PlatformCardData } from '../types';
import { getAuthToken } from '../services/api';
import { Logo } from './Logo';
import { useTheme } from '../utils/theme';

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
  loginStreak?: number;
  onSync?: () => void;
  onOpenShortcuts?: () => void;
  onCelebrateStreak?: () => void;
  onOpenAuth?: () => void;
  onLogout?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenCommandPalette?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onTabChange,
  user,
  platforms = [],
  lastSyncedText,
  isSyncing = false,
  loginStreak = 0,
  onSync,
  onOpenShortcuts,
  onCelebrateStreak,
  onOpenAuth,
  onLogout,
  isMobileOpen = false,
  onCloseMobile,
  onOpenCommandPalette,
  isCollapsed = false,
  onToggleCollapse
}) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const isLoggedIn = !!user || !!getAuthToken();
  const connectedPlatforms = platforms.filter(p => p.connected);
  const isPracticeActive = currentTab.startsWith('practice-');
  const [practiceExpanded, setPracticeExpanded] = useState<boolean>(true);

  // Sliding active pill geometry inside the scrollable nav container
  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Partial<Record<NavItem, HTMLButtonElement | null>>>({});
  const [pillStyle, setPillStyle] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 34,
    visible: false
  });

  useEffect(() => {
    if (isPracticeActive) {
      setPracticeExpanded(true);
    }
  }, [isPracticeActive]);

  const measureActivePill = () => {
    const container = navContainerRef.current;
    const activeEl = itemRefs.current[currentTab];
    if (!container || !activeEl) {
      setPillStyle(prev => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    const top = elRect.top - containerRect.top + container.scrollTop;
    setPillStyle({
      top,
      height: elRect.height,
      visible: true
    });
  };

  useLayoutEffect(() => {
    measureActivePill();
    const raf = requestAnimationFrame(measureActivePill);
    const timer = window.setTimeout(measureActivePill, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [currentTab, practiceExpanded, isCollapsed, connectedPlatforms.length]);

  const practiceSubItems: { id: NavItem; label: string; icon: React.ElementType }[] = [
    { id: 'practice-recommendations', label: 'Smart Recommendations', icon: Sparkles },
    { id: 'practice-patterns', label: 'DSA Patterns', icon: Grid3X3 },
    { id: 'practice-interview', label: 'Interview Prep', icon: Briefcase },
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileOpen && onCloseMobile) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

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

  const renderContent = (isMobile: boolean = false) => {
    const collapsed = !isMobile && isCollapsed;

    return (
      <div className="flex h-full w-full max-w-full sidebar-glass text-[var(--text)] select-none overflow-hidden">
        {/* LEFT MAIN GLASS COLUMN */}
        <div className="flex flex-col justify-between flex-1 min-w-0 h-full overflow-hidden">
          <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
            {/* Brand Header */}
            <div
              className={`px-3.5 py-3.5 border-b border-[var(--border)] flex items-center ${
                collapsed ? 'justify-center flex-col gap-2' : 'justify-between'
              } shrink-0`}
            >
              {collapsed ? (
                <>
                  <Logo size="sm" showVersion={false} showSubtitle={false} showText={false} />
                  {onToggleCollapse && (
                    <button
                      type="button"
                      onClick={onToggleCollapse}
                      aria-label="Expand sidebar"
                      title="Expand sidebar ([ or B)"
                      data-testid="sidebar-collapse-toggle"
                      className="liquid-btn elastic-pill p-1.5 rounded-xl bg-[var(--glass-pill-bg)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/40 transition flex items-center justify-center"
                    >
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </button>
                  )}
                </>
              ) : (
                <>
                  <Logo size="md" showVersion={true} showSubtitle={true} />
                  {isMobile && onCloseMobile && (
                    <button
                      onClick={onCloseMobile}
                      aria-label="Close navigation drawer"
                      className="liquid-btn p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition min-w-[36px] min-h-[36px] flex items-center justify-center"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Quick Search / Command Palette shortcut trigger */}
            <div className="p-3 pb-1.5 shrink-0">
              <button
                onClick={() => {
                  if (onOpenCommandPalette) onOpenCommandPalette();
                  if (onCloseMobile) onCloseMobile();
                }}
                title="Search or jump to... (⌘K or /)"
                className={`liquid-btn glass-pill w-full flex items-center ${
                  collapsed ? 'justify-center px-2 py-2' : 'justify-between px-2.5 py-2'
                } rounded-xl text-xs text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/40 transition-all shadow-sm`}
              >
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  {!collapsed && <span className="truncate">Search...</span>}
                </div>
                {!collapsed && <kbd className="text-[10px] shrink-0 font-mono">⌘K</kbd>}
              </button>
            </div>

            {/* Scrollable Navigation Sections with Fluid Sliding Active Pill */}
            <div
              ref={navContainerRef}
              className="relative p-3 space-y-4 overflow-y-auto flex-1 min-h-0 no-scrollbar"
            >
              {/* Sliding Active Pill */}
              {pillStyle.visible && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 right-3 rounded-xl bg-[var(--primary)] shadow-[0_6px_20px_rgba(79,70,229,0.22)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-0"
                  style={{
                    top: `${pillStyle.top}px`,
                    height: `${pillStyle.height}px`
                  }}
                />
              )}

              {sections.map(section => (
                <React.Fragment key={section.title}>
                  <div className="space-y-1 relative z-10">
                    {!collapsed && (
                      <span className="px-2.5 text-[10px] font-mono font-semibold text-[var(--muted)] tracking-wider block">
                        {section.title}
                      </span>
                    )}
                    <nav className="space-y-0.5">
                      {section.items.map(item => {
                        const Icon = item.icon;
                        const isActive = currentTab === item.id;
                        const isPlatformsItem = item.id === 'platforms';
                        return (
                          <div key={item.id} className="space-y-0.5">
                            <button
                              ref={el => {
                                itemRefs.current[item.id] = el;
                              }}
                              onClick={() => handleNavClick(item.id)}
                              title={item.label}
                              className={`relative w-full flex items-center ${
                                collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-1.5'
                              } rounded-xl text-xs font-medium transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                                isActive
                                  ? `${!pillStyle.visible ? 'bg-[var(--primary)]' : ''} text-[var(--on-primary)] font-semibold`
                                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                              }`}
                            >
                              <Icon
                                className={`w-4 h-4 shrink-0 transition-colors ${
                                  isActive ? 'text-[var(--on-primary)]' : 'text-[var(--muted)]'
                                }`}
                              />
                              {!collapsed && <span className="truncate">{item.label}</span>}
                              {!collapsed && isPlatformsItem && connectedPlatforms.length > 0 && (
                                <span
                                  className={`ml-auto px-1.5 py-0.2 rounded text-[10px] font-mono font-bold border ${
                                    isActive
                                      ? 'bg-[var(--on-primary)]/15 text-[var(--on-primary)] border-[var(--on-primary)]/25'
                                      : 'bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--accent)]/30'
                                  }`}
                                >
                                  {connectedPlatforms.length}
                                </span>
                              )}
                            </button>

                            {!collapsed && isPlatformsItem && connectedPlatforms.length > 0 && (
                              <div className="pl-6 pr-2 py-0.5 space-y-0.5">
                                {connectedPlatforms.map(cp => (
                                  <div
                                    key={cp.platform}
                                    onClick={() => handleNavClick('platforms')}
                                    className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)] transition cursor-pointer px-1 py-0.5 rounded hover:bg-[var(--surface-hover)]"
                                  >
                                    <span className="flex items-center gap-1.5 truncate">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          cp.is_verified ? 'bg-[var(--accent)] animate-pulse' : 'bg-[var(--warm)]'
                                        }`}
                                      />
                                      <span className="capitalize text-[10px] text-[var(--muted)]">{cp.platform}:</span>
                                    </span>
                                    <span
                                      className={`truncate font-medium text-[10px] max-w-[90px] ${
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

                  {/* Expandable Practice Hub */}
                  {section.title === 'INSIGHTS' && (
                    <div className="space-y-1 relative z-10">
                      <button
                        type="button"
                        onClick={() => {
                          if (collapsed && onToggleCollapse) {
                            onToggleCollapse();
                            setPracticeExpanded(true);
                          } else {
                            setPracticeExpanded(prev => !prev);
                          }
                        }}
                        aria-expanded={practiceExpanded}
                        title="Practice Hub"
                        className={`w-full flex items-center ${
                          collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-1.5'
                        } rounded-xl text-xs font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                          isPracticeActive
                            ? 'text-[var(--text)] font-semibold bg-[var(--surface-hover)]'
                            : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <Rocket
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isPracticeActive ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                          }`}
                        />
                        {!collapsed && <span className="truncate">Practice Hub</span>}
                        {!collapsed && (
                          <span className="ml-auto text-[var(--muted)] shrink-0">
                            {practiceExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </span>
                        )}
                      </button>

                      {practiceExpanded && !collapsed && (
                        <nav className="pl-3 space-y-0.5 border-l border-[var(--border-subtle)] ml-4">
                          {practiceSubItems.map(sub => {
                            const SubIcon = sub.icon;
                            const isSubActive = currentTab === sub.id;
                            return (
                              <button
                                key={sub.id}
                                ref={el => {
                                  itemRefs.current[sub.id] = el;
                                }}
                                onClick={() => handleNavClick(sub.id)}
                                className={`relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                                  isSubActive
                                    ? 'text-[var(--on-primary)] font-semibold'
                                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                    isSubActive ? 'text-[var(--on-primary)]' : 'text-[var(--muted)]'
                                  }`}
                                />
                                <span className="truncate">{sub.label}</span>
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
              <div className="pt-2 border-t border-[var(--border)] relative z-10">
                <button
                  ref={el => {
                    itemRefs.current['settings'] = el;
                  }}
                  onClick={() => handleNavClick('settings')}
                  title="Settings"
                  className={`relative w-full flex items-center ${
                    collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-1.5'
                  } rounded-xl text-xs font-medium transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                    currentTab === 'settings'
                      ? 'text-[var(--on-primary)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Settings
                    className={`w-4 h-4 shrink-0 ${
                      currentTab === 'settings' ? 'text-[var(--on-primary)]' : 'text-[var(--muted)]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">Settings</span>}
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Section: Streak Card + User Profile */}
          <div className="p-3 border-t border-[var(--border)] space-y-2 backdrop-blur-xl shrink-0">
            {!collapsed && loginStreak > 0 && (
              <button
                type="button"
                onClick={onCelebrateStreak}
                className="liquid-btn glass-pill w-full p-2.5 rounded-xl flex items-center justify-between text-left hover:border-[var(--accent)]/40 transition-all"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-[var(--warm-muted)] text-[var(--warm)] flex items-center justify-center shrink-0">
                    <Flame className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--text)] leading-tight tabular-nums">
                      {loginStreak}-Day Streak
                    </div>
                    <div className="text-[10px] text-[var(--muted)] truncate">Tap to celebrate</div>
                  </div>
                </div>
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              </button>
            )}

            {/* Collapsed quick controls */}
            {collapsed && (
              <div className="flex flex-col items-center gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  title="Toggle Dark / Light theme (D)"
                  className="liquid-btn elastic-pill glass-pill w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text)]"
                >
                  {isDark ? <Moon className="w-4 h-4 text-[var(--accent)]" /> : <Sun className="w-4 h-4 text-[var(--warm)]" />}
                </button>
                {onOpenShortcuts && (
                  <button
                    type="button"
                    onClick={onOpenShortcuts}
                    aria-label="Keyboard shortcuts"
                    title="Keyboard shortcuts (?)"
                    className="liquid-btn elastic-pill glass-pill w-9 h-9 rounded-xl flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* User Session Row */}
            <div
              className={`flex items-center ${
                collapsed ? 'justify-center p-1.5' : 'justify-between p-2'
              } rounded-xl bg-[var(--glass-pill-bg)] border border-[var(--border)] gap-2`}
            >
              <div className={`flex items-center gap-2 min-w-0 ${collapsed ? '' : 'flex-1'}`}>
                <div
                  title={user?.name || user?.email || 'Developer'}
                  className="w-7 h-7 rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-bold text-xs shrink-0 font-mono shadow-sm"
                >
                  {user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')}
                </div>
                {!collapsed && (
                  <div className="flex flex-col text-left min-w-0 flex-1">
                    <span className="text-xs font-medium text-[var(--text)] truncate leading-tight">
                      {user?.name || (user?.email ? user.email.split('@')[0] : 'Developer')}
                    </span>
                    <span className="text-[10px] text-[var(--muted)] truncate font-mono" title={user?.email || ''}>
                      {user?.email || (isLoggedIn ? 'Active Session' : 'Offline')}
                    </span>
                  </div>
                )}
              </div>

              {!collapsed && (isLoggedIn ? (
                <button
                  onClick={() => {
                    if (onLogout) onLogout();
                    if (onCloseMobile) onCloseMobile();
                  }}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-muted)] transition shrink-0"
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
              ))}
            </div>

            {!collapsed && (
              <div className="px-1 flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSyncing ? 'bg-[var(--warm)] animate-ping' : 'bg-[var(--neon-emerald)]'
                    }`}
                  />
                  <span>{isSyncing ? 'Syncing...' : 'Synced'}</span>
                </div>
                <span>{lastSyncedText}</span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT-SIDE SLIM UTILITY STRIP (Visible in Expanded Desktop State) */}
        {!collapsed && !isMobile && (
          <div
            data-testid="sidebar-utility-strip"
            className="w-11 shrink-0 border-l border-[var(--border)] bg-[var(--glass-pill-bg)] flex flex-col items-center justify-between py-3.5"
          >
            {/* Top: Collapse Button (<) */}
            {onToggleCollapse ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar ([ or B)"
                data-testid="sidebar-collapse-toggle"
                className="liquid-btn elastic-pill w-8 h-8 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/50 flex items-center justify-center shadow-sm"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : <span />}

            {/* Middle: Quick Utility Actions */}
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
                title="Toggle Theme (D)"
                className="liquid-btn elastic-pill w-8 h-8 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/40 flex items-center justify-center"
              >
                {isDark ? <Moon className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Sun className="w-3.5 h-3.5 text-[var(--warm)]" />}
              </button>

              {onSync && (
                <button
                  type="button"
                  onClick={onSync}
                  disabled={isSyncing}
                  aria-label="Quick Sync"
                  title="Sync all platforms"
                  className="liquid-btn elastic-pill w-8 h-8 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--accent)] hover:border-[var(--accent)]/40 flex items-center justify-center disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                </button>
              )}

              {onOpenShortcuts && (
                <button
                  type="button"
                  onClick={onOpenShortcuts}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts (?)"
                  data-testid="utility-shortcuts-btn"
                  className="liquid-btn elastic-pill w-8 h-8 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/40 flex items-center justify-center"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              )}

              {onCelebrateStreak && (
                <button
                  type="button"
                  onClick={onCelebrateStreak}
                  aria-label="Celebrate login streak"
                  title={`Streak: ${loginStreak}d — Celebrate`}
                  className="liquid-btn elastic-pill w-8 h-8 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--warm)] hover:border-[var(--warm)]/50 flex items-center justify-center"
                >
                  <Flame className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Bottom: Status Pulse */}
            <div
              title={isSyncing ? 'Syncing...' : `Synced ${lastSyncedText}`}
              className="w-2.5 h-2.5 rounded-full bg-[var(--neon-emerald)] shadow-[0_0_8px_var(--neon-emerald)]"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* 1. Desktop Persistent Glassy Sidebar V10 */}
      <aside
        className={`hidden lg:flex shrink-0 overflow-hidden z-20 lg:my-4 lg:ml-4 lg:h-[calc(100%-2rem)] lg:rounded-[28px] lg:border lg:border-[var(--border)] lg:shadow-[var(--glass-shadow)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed ? 'w-[78px]' : 'w-[308px] xl:w-[322px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* 2. Mobile Navigation Drawer & Backdrop */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[var(--overlay-bg)] backdrop-blur-md transition-opacity duration-300"
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation Menu"
            className="fixed top-2 bottom-2 left-2 w-72 max-w-[85vw] z-50 flex flex-col justify-between rounded-3xl overflow-hidden border border-[var(--border)] shadow-2xl safe-bottom transform transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] translate-x-0"
          >
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
