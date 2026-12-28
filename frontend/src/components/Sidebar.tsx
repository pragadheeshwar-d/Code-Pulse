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
  Medal,
  HelpCircle,
  Flame,
  Sun,
  Moon,
  User as UserIcon,
  Users,
  FolderKanban,
  ClipboardList,
  FileSpreadsheet,
  Building2,
  ShieldCheck,
  GraduationCap,
  Activity
} from 'lucide-react';
import { UserProfile, PlatformCardData } from '../types';
import { getAuthToken } from '../services/api';
import { Logo } from './Logo';
import { getStoredAvatar, subscribeAvatarChange } from '../utils/avatarStorage';

export type NavItem =
  | 'dashboard'
  | 'platforms'
  | 'problems'
  | 'assignments'
  | 'courses'
  | 'notifications'
  | 'campus-dashboard'
  | 'campus-leaderboard'
  | 'analytics'
  | 'goals'
  | 'contests'
  | 'activity'
  | 'github'
  | 'profile'
  | 'leaderboard'
  | 'card'
  | 'settings'
  | 'prof-overview'
  | 'prof-students'
  | 'prof-batches'
  | 'prof-assignments'
  | 'prof-courses'
  | 'prof-evaluations'
  | 'prof-announcements'
  | 'prof-departments'
  | 'prof-analytics'
  | 'prof-leaderboard'
  | 'prof-reports'
  | 'prof-settings'
  | 'admin-institutions'
  | 'admin-health'
  | 'admin-dashboard'
  | 'admin-users'
  | 'admin-operations'
  | 'admin-security'
  | 'admin-config';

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
  const userKey = user?.email || user?.id;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => getStoredAvatar(userKey));

  useEffect(() => {
    setAvatarUrl(getStoredAvatar(userKey));
    return subscribeAvatarChange(() => setAvatarUrl(getStoredAvatar(userKey)));
  }, [userKey]);

  const isLoggedIn = !!user || !!getAuthToken();
  const connectedPlatforms = platforms.filter(p => p.connected);

  // Sliding active pill geometry inside the scrollable nav container
  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Partial<Record<NavItem, HTMLButtonElement | null>>>({});
  const [pillStyle, setPillStyle] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 34,
    visible: false
  });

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
  }, [currentTab, isCollapsed, connectedPlatforms.length]);

  const userRole = user?.role || 'student';
  const isProfessorView = userRole === 'professor' || (userRole === 'super_admin' && currentTab.startsWith('prof-'));
  const isDarkNav = false;

  const professorSections: NavSection[] = [
    {
      title: 'INSTITUTION',
      items: [
        { id: 'prof-overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'prof-students', label: 'Student Management', icon: Users },
        { id: 'prof-departments', label: 'Departments', icon: Building2 },
        { id: 'prof-batches', label: 'Batch Management', icon: FolderKanban },
        { id: 'prof-courses', label: 'Courses', icon: BookOpen },
        { id: 'prof-assignments', label: 'Problem Assignment', icon: ClipboardList },
        { id: 'prof-evaluations', label: 'Evaluations', icon: ShieldCheck },
        { id: 'prof-announcements', label: 'Announcements', icon: HelpCircle }
      ]
    },
    {
      title: 'ANALYTICS & REPORTS',
      items: [
        { id: 'prof-analytics', label: 'Performance Analytics', icon: BarChart3 },
        { id: 'prof-leaderboard', label: 'Leaderboard', icon: Medal },
        { id: 'prof-reports', label: 'Reports', icon: FileSpreadsheet },
        { id: 'prof-settings', label: 'Settings', icon: Settings }
      ]
    }
  ];

  const isEnrolledStudent = userRole === 'student' && Boolean(user?.institution?.id);

  const studentSections: NavSection[] = [
    {
      title: 'WORKSPACE',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'problems', label: 'Problems', icon: FileCode2 },
        { id: 'goals', label: 'Goals', icon: Target },
        { id: 'activity', label: 'Activity', icon: Calendar }
      ]
    },
    ...(isEnrolledStudent
      ? [
          {
            title: 'CAMPUS',
            items: [
              { id: 'campus-dashboard' as NavItem, label: 'Campus Dashboard', icon: GraduationCap },
              { id: 'assignments' as NavItem, label: 'Assignments', icon: ClipboardList },
              { id: 'campus-leaderboard' as NavItem, label: 'Campus Leaderboard', icon: Medal }
            ]
          }
        ]
      : []),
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
        { id: 'github', label: 'GitHub', icon: GitBranch },
        { id: 'profile', label: 'Profile', icon: UserIcon },
        { id: 'leaderboard', label: 'Global Leaderboard', icon: Medal },
        { id: 'card', label: 'CodePulse Card', icon: Sparkles }
      ]
    }
  ];

  const sections: NavSection[] =
    userRole === 'professor'
      ? professorSections
      : userRole === 'super_admin'
      ? [
          {
            title: 'SUPER ADMIN',
            items: [
              { id: 'admin-dashboard', label: 'Admin Overview', icon: LayoutDashboard },
              { id: 'admin-institutions', label: 'Institutions & Roles', icon: Building2 },
              { id: 'admin-users', label: 'User Directory', icon: Users },
              { id: 'admin-operations', label: 'Sync & Operations', icon: Activity },
              { id: 'admin-security', label: 'Security & Audit', icon: ShieldCheck },
              { id: 'admin-config', label: 'Configuration', icon: Settings },
              { id: 'admin-health', label: 'System Health & Catalog', icon: Activity }
            ]
          },
          ...professorSections.map(sec => ({
            ...sec,
            items: sec.items.filter(item => item.id !== 'prof-settings')
          }))
        ]
      : studentSections;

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
      <div
        className={`flex h-full w-full max-w-full select-none overflow-hidden ${
          isDarkNav
            ? 'bg-[#0B1120] text-slate-100 border-r border-slate-800/80'
            : 'sidebar-glass text-[var(--text)]'
        }`}
      >
        {/* LEFT MAIN GLASS COLUMN */}
        <div className="flex flex-col justify-between flex-1 min-w-0 h-full overflow-hidden">
          <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
            {/* Brand Header */}
            <div
              className={`border-b ${isDarkNav ? 'border-slate-800/80' : 'border-[var(--border)]'} flex items-center ${
                collapsed ? 'px-1.5 py-2.5 justify-center flex-col gap-1.5' : 'px-3.5 py-3.5 justify-between'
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
            <div className={`${collapsed ? 'p-1.5 pb-1' : 'p-3 pb-1.5'} shrink-0`}>
              <button
                onClick={() => {
                  if (onOpenCommandPalette) onOpenCommandPalette();
                  if (onCloseMobile) onCloseMobile();
                }}
                title="Jump to page or action... (Ctrl+K or /)"
                className={`w-full flex items-center ${
                  collapsed ? 'justify-center px-2 py-2' : 'justify-between px-2.5 py-2'
                } rounded-xl text-xs transition-all shadow-sm ${
                  isDarkNav
                    ? 'bg-slate-800/70 border border-slate-700/80 text-slate-300 hover:text-white hover:border-blue-500/50'
                    : 'liquid-btn glass-pill text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Search className={`w-3.5 h-3.5 shrink-0 ${isDarkNav ? 'text-blue-400' : 'text-[var(--accent)]'}`} />
                  {!collapsed && <span className="truncate">Jump to page or action...</span>}
                </div>
                {!collapsed && (
                  <kbd className="text-[10px] shrink-0 font-mono">
                    {typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘K' : 'Ctrl+K'}
                  </kbd>
                )}
              </button>
            </div>

            {/* Scrollable Navigation Sections with Fluid Sliding Active Pill */}
            <div
              ref={navContainerRef}
              className={`relative ${collapsed ? 'px-1.5 py-2 space-y-2' : 'p-3 space-y-4'} overflow-y-auto flex-1 min-h-0 no-scrollbar`}
            >
              {/* Sliding Active Pill */}
              {pillStyle.visible && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute ${collapsed ? 'left-1.5 right-1.5' : 'left-3 right-3'} rounded-xl ${
                    isProfessorView || userRole === 'super_admin'
                      ? 'bg-gradient-to-r from-blue-600 to-purple-600 shadow-[0_6px_20px_rgba(79,70,229,0.28)]'
                      : 'bg-[var(--primary)] shadow-[0_6px_20px_rgba(79,70,229,0.22)]'
                  } transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-0`}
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
                      <span className={`px-2.5 text-[10px] font-mono font-semibold tracking-wider block ${isDarkNav ? 'text-slate-400' : 'text-[var(--muted)]'}`}>
                        {section.title}
                      </span>
                    )}
                    <nav aria-label={section.title} className="space-y-0.5">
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
                              aria-current={isActive ? 'page' : undefined}
                              className={`relative w-full flex items-center ${
                                collapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-1.5'
                              } rounded-xl text-xs font-medium transition-colors duration-200 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                                isActive
                                  ? `${!pillStyle.visible ? (isProfessorView || userRole === 'super_admin' ? 'bg-gradient-to-r from-blue-600 to-purple-600' : 'bg-[var(--primary)]') : ''} text-white font-semibold`
                                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                              }`}
                            >
                              <Icon
                                className={`w-4 h-4 shrink-0 transition-colors ${
                                  isActive
                                    ? 'text-white'
                                    : 'text-[var(--muted)]'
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
                </React.Fragment>
              ))}

              {/* Settings Nav Item (only for non-professor roles, since Professor already has Settings in Analytics & Reports) */}
              {userRole !== 'professor' && (
              <div className={`pt-2 border-t ${isDarkNav ? 'border-slate-800/80' : 'border-[var(--border)]'} relative z-10`}>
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
                      ? isDarkNav ? 'text-white font-semibold' : 'text-[var(--on-primary)] font-semibold'
                      : isDarkNav ? 'text-slate-300 hover:text-white hover:bg-slate-800/70' : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Settings
                    className={`w-4 h-4 shrink-0 ${
                      currentTab === 'settings'
                        ? isDarkNav ? 'text-white' : 'text-[var(--on-primary)]'
                        : isDarkNav ? 'text-slate-400' : 'text-[var(--muted)]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">Settings</span>}
                </button>
              </div>
              )}
            </div>
          </div>

          {/* Bottom Section: User Profile */}
          <div className={`${collapsed ? 'p-1.5 space-y-1.5' : 'p-3 space-y-2'} border-t ${isDarkNav ? 'border-slate-800/80' : 'border-[var(--border)]'} backdrop-blur-xl shrink-0`}>

            {/* User Session Row */}
            <div
              className={`flex items-center ${
                collapsed ? 'justify-center p-1.5' : 'justify-between p-2'
              } rounded-xl ${isDarkNav ? 'bg-slate-800/70 border border-slate-700/70' : 'bg-[var(--glass-pill-bg)] border border-[var(--border)]'} gap-2`}
            >
              <div className={`flex items-center gap-2 min-w-0 ${collapsed ? '' : 'flex-1'}`}>
                <div
                  title={user?.name || user?.email || 'Developer'}
                  className="w-7 h-7 rounded-full overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-bold text-xs shrink-0 font-mono shadow-sm"
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Profile avatar" className="w-full h-full object-cover" />
                  ) : (
                    user?.name ? user.name.charAt(0).toUpperCase() : (user?.email ? user.email.charAt(0).toUpperCase() : 'U')
                  )}
                </div>
                {!collapsed && (
                  <div className="flex flex-col text-left min-w-0 flex-1">
                    <span className={`text-xs font-medium truncate leading-tight ${isDarkNav ? 'text-white' : 'text-[var(--text)]'}`}>
                      {user?.name || (user?.email ? user.email.split('@')[0] : 'Developer')}
                    </span>
                    <span className={`text-[10px] truncate font-mono ${isDarkNav ? 'text-slate-400' : 'text-[var(--muted)]'}`} title={user?.email || ''}>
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
                  className={`p-1.5 rounded-md transition shrink-0 ${isDarkNav ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/15' : 'text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-muted)]'}`}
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
              <div className={`px-1 flex items-center justify-between text-[10px] font-mono ${isDarkNav ? 'text-slate-400' : 'text-[var(--muted)]'}`}>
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

            {/* Clean Utility Strip: Collapse + Live Sync Dot */}
            <div className="flex-1" />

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
        className={`hidden lg:flex shrink-0 overflow-hidden z-20 lg:my-4 lg:ml-4 lg:h-[calc(100%-2rem)] lg:border lg:border-[var(--border)] lg:shadow-[var(--glass-shadow)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed ? 'w-[62px] lg:rounded-[22px]' : 'w-[308px] xl:w-[322px] lg:rounded-[28px]'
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
