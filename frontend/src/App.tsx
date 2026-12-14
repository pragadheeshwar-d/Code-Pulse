import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Sidebar, NavItem } from './components/Sidebar';
import { Header } from './components/Header';
import { ConnectModal } from './components/ConnectModal';
import { CreateGoalModal } from './components/CreateGoalModal';
import { PlatformDetailModal } from './components/PlatformDetailModal';
import { AuthModal } from './components/AuthModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { CommandPalette } from './components/CommandPalette';
import { ToastProvider, useToast } from './components/Toast';
import { AntigravityBackdrop } from './components/AntigravityBackdrop';
import { ThemeProvider, useTheme } from './utils/theme';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { PulseLoader } from './components/PulseLoader';
import { Logo } from './components/Logo';
import { ThemeToggle } from './components/ThemeToggle';
import { deriveUsernameHandle } from './pages/ProfilePage';
import {
  savePublicProfileSnapshot,
  loadPublicProfileSnapshot
} from './utils/publicProfileCache';
import { AppreciationBanner, AppreciationPayload } from './components/AppreciationBanner';
import {
  LoginStreakState,
  getLoginStreakState,
  recordDailyLoginCheckIn,
  simulateNextDayCheckIn,
  resetLoginStreak
} from './utils/loginStreak';

// Pages
import { DashboardPage } from './pages/DashboardPage';
const PlatformsPage = lazy(() => import('./pages/PlatformsPage').then(m => ({ default: m.PlatformsPage })));
const ProblemsPage = lazy(() => import('./pages/ProblemsPage').then(m => ({ default: m.ProblemsPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then(m => ({ default: m.AnalyticsPage })));
const GoalsPage = lazy(() => import('./pages/GoalsPage').then(m => ({ default: m.GoalsPage })));
const ContestsPage = lazy(() => import('./pages/ContestsPage').then(m => ({ default: m.ContestsPage })));
const ActivityPage = lazy(() => import('./pages/ActivityPage').then(m => ({ default: m.ActivityPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const GitHubPage = lazy(() => import('./pages/GitHubPage').then(m => ({ default: m.GitHubPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage').then(m => ({ default: m.LeaderboardPage })));
const CodePulseCardPage = lazy(() => import('./pages/CodePulseCardPage').then(m => ({ default: m.CodePulseCardPage })));
const StudentAssignmentsPage = lazy(() => import('./pages/StudentAssignmentsPage').then(m => ({ default: m.StudentAssignmentsPage })));
const CampusDashboardPage = lazy(() => import('./pages/CampusDashboardPage').then(m => ({ default: m.CampusDashboardPage })));
const CampusLeaderboardPage = lazy(() => import('./pages/CampusLeaderboardPage').then(m => ({ default: m.CampusLeaderboardPage })));
const ProfessorOverviewPage = lazy(() => import('./pages/professor/ProfessorOverviewPage').then(m => ({ default: m.ProfessorOverviewPage })));
const ProfessorStudentsPage = lazy(() => import('./pages/professor/ProfessorStudentsPage').then(m => ({ default: m.ProfessorStudentsPage })));
const ProfessorBatchesPage = lazy(() => import('./pages/professor/ProfessorBatchesPage').then(m => ({ default: m.ProfessorBatchesPage })));
const ProfessorAssignmentsPage = lazy(() => import('./pages/professor/ProfessorAssignmentsPage').then(m => ({ default: m.ProfessorAssignmentsPage })));
const ProfessorAnalyticsPage = lazy(() => import('./pages/professor/ProfessorAnalyticsPage').then(m => ({ default: m.ProfessorAnalyticsPage })));
const ProfessorLeaderboardPage = lazy(() => import('./pages/professor/ProfessorLeaderboardPage').then(m => ({ default: m.ProfessorLeaderboardPage })));
const ProfessorReportsPage = lazy(() => import('./pages/professor/ProfessorReportsPage').then(m => ({ default: m.ProfessorReportsPage })));
const ProfessorSettingsPage = lazy(() => import('./pages/professor/ProfessorSettingsPage').then(m => ({ default: m.ProfessorSettingsPage })));
const AdminInstitutionsPage = lazy(() => import('./pages/admin/AdminInstitutionsPage').then(m => ({ default: m.AdminInstitutionsPage })));
const AdminSystemHealthPage = lazy(() => import('./pages/admin/AdminSystemHealthPage').then(m => ({ default: m.AdminSystemHealthPage })));

const PageSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse">
    <div className="h-10 bg-[var(--surface)] border border-[var(--border)] rounded-xl w-1/3"></div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="h-32 bg-[var(--surface)] border border-[var(--border)] rounded-xl"></div>
      <div className="h-32 bg-[var(--surface)] border border-[var(--border)] rounded-xl"></div>
      <div className="h-32 bg-[var(--surface)] border border-[var(--border)] rounded-xl"></div>
    </div>
    <div className="h-64 bg-[var(--surface)] border border-[var(--border)] rounded-xl"></div>
  </div>
);

// API & Types
import { api, getAuthToken, removeAuthToken } from './services/api';
import {
  PlatformCardData,
  DashboardOverview,
  ChartPoint,
  HeatmapDay,
  DifficultyData,
  TopicData,
  RecentProblem,
  Goal,
  ContestRecord,
  SyncLog,
  UserProfile,
  UserSettings,
  PlatformType
} from './types';

const VALID_NAV_ITEMS: NavItem[] = [
  'dashboard',
  'platforms',
  'problems',
  'assignments',
  'campus-dashboard',
  'campus-leaderboard',
  'analytics',
  'goals',
  'contests',
  'activity',
  'github',
  'profile',
  'leaderboard',
  'card',
  'settings',
  'prof-overview',
  'prof-students',
  'prof-batches',
  'prof-assignments',
  'prof-analytics',
  'prof-leaderboard',
  'prof-reports',
  'prof-settings',
  'admin-institutions',
  'admin-health'
];

const NAV_TO_PATH: Record<NavItem, string> = {
  dashboard: '/',
  platforms: '/platforms',
  problems: '/problems',
  assignments: '/assignments',
  'campus-dashboard': '/campus',
  'campus-leaderboard': '/campus/leaderboard',
  analytics: '/analytics',
  goals: '/goals',
  contests: '/contests',
  activity: '/activity',
  github: '/github',
  profile: '/profile',
  leaderboard: '/leaderboard',
  card: '/card',
  settings: '/settings',
  'prof-overview': '/professor',
  'prof-students': '/professor/students',
  'prof-batches': '/professor/batches',
  'prof-assignments': '/professor/assignments',
  'prof-analytics': '/professor/analytics',
  'prof-leaderboard': '/professor/leaderboard',
  'prof-reports': '/professor/reports',
  'prof-settings': '/professor/settings',
  'admin-institutions': '/admin/institutions',
  'admin-health': '/admin/health'
};

const parsePublicProfileRoute = (pathname?: string): { isPublicRoute: boolean; handle: string | null; isCard: boolean } => {
  if (typeof window === 'undefined' && !pathname) return { isPublicRoute: false, handle: null, isCard: false };
  const raw = pathname ?? window.location.pathname;
  const path = raw.replace(/^\/+|\/+$/g, '');
  const lower = path.toLowerCase();
  if (lower.startsWith('@')) {
    const parts = path.slice(1).split('/');
    const handle = parts[0] || null;
    const isCard = parts[1]?.toLowerCase() === 'card';
    return { isPublicRoute: !!handle, handle, isCard };
  }
  if (lower.startsWith('profile/')) {
    const parts = path.slice('profile/'.length).split('/');
    const handle = parts[0] || null;
    const isCard = parts[1]?.toLowerCase() === 'card';
    return { isPublicRoute: !!handle, handle, isCard };
  }
  return { isPublicRoute: false, handle: null, isCard: false };
};

const getTabFromPathname = (): NavItem => {
  if (typeof window === 'undefined') return 'dashboard';
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if ((path.startsWith('@') || path.startsWith('profile/')) && path.endsWith('/card')) return 'card';
  if (path.startsWith('@') || path === 'profile' || path.startsWith('profile/')) return 'profile';
  if (VALID_NAV_ITEMS.includes(path as NavItem)) {
    return path as NavItem;
  }
  return 'dashboard';
};

const MainAppContent: React.FC = () => {
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();
  const [currentTab, setCurrentTab] = useState<NavItem>(getTabFromPathname);
  const [routePath, setRoutePath] = useState<string>(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [user, setUser] = useState<UserProfile | null>(null);

  const navigateToPath = useCallback((path: string, tab?: NavItem) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState(tab ? { tab } : {}, '', path);
    }
    setRoutePath(path);
  }, []);

  const handleTabChange = useCallback((tab: NavItem) => {
    setCurrentTab(tab);
    setIsMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      let newPath = NAV_TO_PATH[tab] || `/${tab}`;
      if (tab === 'profile' && user) {
        newPath = `/@${deriveUsernameHandle(user)}`;
      } else if (tab === 'card' && user) {
        newPath = `/@${deriveUsernameHandle(user)}/card`;
      }
      navigateToPath(newPath, tab);
    }
  }, [user, navigateToPath]);

  // Sync /@username URL when viewing Profile or Card while logged in
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user || typeof window === 'undefined') return;
    const handle = deriveUsernameHandle(user);
    if (currentTab === 'profile' && window.location.pathname === '/profile') {
      const next = `/@${handle}`;
      window.history.replaceState({ tab: 'profile' }, '', next);
      setRoutePath(next);
    } else if (currentTab === 'card' && window.location.pathname === '/card') {
      const next = `/@${handle}/card`;
      window.history.replaceState({ tab: 'card' }, '', next);
      setRoutePath(next);
    }
  }, [authStatus, user, currentTab]);

  useEffect(() => {
    const handlePopState = () => {
      const tab = getTabFromPathname();
      setCurrentTab(tab);
      setRoutePath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Application State
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [platforms, setPlatforms] = useState<PlatformCardData[]>([]);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [chartPeriod, setChartPeriod] = useState<string>('30d');
  const [activityData, setActivityData] = useState<HeatmapDay[]>([]);
  const [activityPlatform, setActivityPlatform] = useState<string>('all');
  const [difficultyData, setDifficultyData] = useState<DifficultyData>({
    easy: { count: 0, percentage: 0 },
    medium: { count: 0, percentage: 0 },
    hard: { count: 0, percentage: 0 },
    total: 0
  });
  const [topicsData, setTopicsData] = useState<TopicData[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [recentProblems, setRecentProblems] = useState<RecentProblem[]>([]);
  const [contests, setContests] = useState<ContestRecord[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [insights, setInsights] = useState<string[]>([]);

  // Public Profile Viewer State (when visiting another user's /@handle link)
  const [publicChartPeriod, setPublicChartPeriod] = useState<string>('30d');
  const [publicActivityPlatform, setPublicActivityPlatform] = useState<string>('all');
  const [publicProfileState, setPublicProfileState] = useState<{
    status: 'idle' | 'loading' | 'loaded' | 'error';
    data: Awaited<ReturnType<typeof api.getPublicProfile>> | null;
    error: string | null;
  }>({ status: 'idle', data: null, error: null });

  const publicRoute = parsePublicProfileRoute(routePath);
  const ownHandle = user ? deriveUsernameHandle(user).toLowerCase() : null;
  const isViewingOtherPublicProfile =
    publicRoute.isPublicRoute &&
    !!publicRoute.handle &&
    (authStatus === 'unauthenticated' ||
      (authStatus === 'authenticated' && ownHandle !== publicRoute.handle.toLowerCase()));

  useEffect(() => {
    if (authStatus === 'checking' || !isViewingOtherPublicProfile || !publicRoute.handle) {
      return;
    }
    let cancelled = false;
    const targetHandle = publicRoute.handle;
    setPublicProfileState(prev => ({
      status: prev.data?.handle.toLowerCase() === targetHandle.toLowerCase() ? 'loaded' : 'loading',
      data: prev.data?.handle.toLowerCase() === targetHandle.toLowerCase() ? prev.data : null,
      error: null
    }));

    api
      .getPublicProfile(targetHandle, {
        period: publicChartPeriod,
        platform: publicActivityPlatform
      })
      .then((data) => {
        if (cancelled) return;
        setPublicProfileState({ status: 'loaded', data, error: null });
      })
      .catch((err: any) => {
        if (cancelled) return;
        // Fallback to localStorage snapshot if offline or viewing a locally cached profile
        const snapshot = loadPublicProfileSnapshot(targetHandle);
        if (snapshot && snapshot.isPublic !== false) {
          setPublicProfileState({
            status: 'loaded',
            data: {
              handle: snapshot.handle,
              isPublic: true,
              user: {
                id: snapshot.handle,
                name: snapshot.name,
                email: '',
                headline: snapshot.headline || undefined,
                created_at: snapshot.updatedAt,
                updated_at: snapshot.updatedAt
              },
              platforms: snapshot.platforms,
              overview: {
                has_data: snapshot.totalSolved > 0,
                total_problems: snapshot.totalSolved,
                active_days: snapshot.activeDays,
                current_streak: snapshot.loginStreak,
                longest_streak: snapshot.bestStreak,
                total_submissions: 0,
                last_synced_at: snapshot.updatedAt
              },
              activityData: snapshot.activityData,
              difficultyData: snapshot.difficultyData,
              topicsData: snapshot.topicsData,
              chartData: snapshot.chartData,
              contests: snapshot.contests
            },
            error: null
          });
          return;
        }
        setPublicProfileState({
          status: 'error',
          data: null,
          error: err?.message || 'Profile not found or private'
        });
      });

    return () => {
      cancelled = true;
    };
  }, [authStatus, isViewingOtherPublicProfile, publicRoute.handle, publicChartPeriod, publicActivityPlatform]);

  // Role-based landing & route guard
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) return;
    const role = user.role || 'student';
    if (role === 'professor') {
      if (!currentTab.startsWith('prof-')) {
        setCurrentTab('prof-overview');
      }
    } else if (role === 'super_admin') {
      if (!currentTab.startsWith('admin-') && !currentTab.startsWith('prof-') && currentTab !== 'settings') {
        setCurrentTab('admin-institutions');
      }
    } else {
      const isCampusRoute = currentTab === 'assignments' || currentTab === 'campus-dashboard' || currentTab === 'campus-leaderboard';
      if (currentTab.startsWith('prof-') || currentTab.startsWith('admin-') || (isCampusRoute && !user.institution?.id)) {
        setCurrentTab('dashboard');
      }
    }
  }, [authStatus, user, currentTab]);

  // Handle ?invite=<token> once authenticated
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) return;
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('invite');
    if (!inviteToken) return;
    api.enrollment
      .acceptInvite(inviteToken)
      .then((res) => {
        toastSuccess('Joined Institution', `Welcome to ${res.institution?.name || 'your campus'}!`);
        params.delete('invite');
        const nextUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
        window.history.replaceState({}, '', nextUrl);
        window.location.reload();
      })
      .catch((err: any) => {
        toastError('Invitation Notice', err?.message || 'Unable to accept campus invitation');
      });
  }, [authStatus, user]);

  // Syncing & UI loading state
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Modals & Command Palette state
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [connectDefaultPlatform, setConnectDefaultPlatform] = useState<PlatformType>('leetcode');
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [isPlatformDetailModalOpen, setIsPlatformDetailModalOpen] = useState(false);
  const [selectedDetailPlatform, setSelectedDetailPlatform] = useState<PlatformCardData | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const { toggleTheme } = useTheme();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('codepulse_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        window.localStorage.setItem('codepulse_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  }, []);

  // Frontend-only Login Streak & Appreciation Celebration State
  const userStreakKey = user?.email || user?.id || 'default';
  const [loginStreak, setLoginStreak] = useState<LoginStreakState>(() => getLoginStreakState('default'));
  const [celebration, setCelebration] = useState<AppreciationPayload | null>(null);

  const triggerCelebration = useCallback((title: string, message: string, streakDays: number, milestone?: number | null) => {
    setCelebration({
      id: Date.now(),
      title,
      message,
      streakDays,
      milestone
    });
  }, []);

  useEffect(() => {
    if (authStatus === 'authenticated' && user) {
      const result = recordDailyLoginCheckIn(user.email || user.id);
      setLoginStreak(result.state);
      if (result.isNewDay) {
        triggerCelebration(
          result.milestoneReached ? `${result.milestoneReached}-Day Streak Milestone!` : 'Daily Check-In Recorded!',
          result.message,
          result.state.currentStreak,
          result.milestoneReached
        );
      }
    }
  }, [authStatus, user, triggerCelebration]);

  const handleCelebrateStreak = useCallback(() => {
    const current = loginStreak.currentStreak || 1;
    triggerCelebration(
      `${current}-Day Streak Appreciation`,
      'Consistency compounds! Every problem solved and every check-in builds unstoppable momentum.',
      current,
      null
    );
  }, [loginStreak.currentStreak, triggerCelebration]);

  const handleSimulateNextDay = useCallback(() => {
    const result = simulateNextDayCheckIn(userStreakKey);
    setLoginStreak(result.state);
    triggerCelebration(
      result.milestoneReached ? `${result.milestoneReached}-Day Streak Milestone!` : `Day ${result.state.currentStreak} Checked In!`,
      result.message,
      result.state.currentStreak,
      result.milestoneReached
    );
  }, [userStreakKey, triggerCelebration]);

  const handleResetLoginStreak = useCallback(() => {
    const fresh = resetLoginStreak(userStreakKey);
    setLoginStreak(fresh);
    toastInfo('Login streak reset', 'Local daily check-in streak cleared.');
  }, [userStreakKey, toastInfo]);

  // Global Keyboard Shortcuts (ignoring text inputs except Escape)
  useEffect(() => {
    let gPending = false;
    let gTimer: number | undefined;

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
        return;
      }

      if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
        setIsShortcutsOpen(false);
        setIsConnectModalOpen(false);
        setIsGoalModalOpen(false);
        setIsPlatformDetailModalOpen(false);
        setIsMobileMenuOpen(false);
        return;
      }

      if (isEditableTarget(e.target)) return;

      // Alt + 1..4 quick navigation
      if (e.altKey && !e.metaKey && !e.ctrlKey) {
        if (e.key === '1') { e.preventDefault(); handleTabChange('dashboard'); return; }
        if (e.key === '2') { e.preventDefault(); handleTabChange('problems'); return; }
        if (e.key === '3') { e.preventDefault(); handleTabChange('analytics'); return; }
        if (e.key === '4') { e.preventDefault(); handleTabChange('contests'); return; }
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key;

      // Two-key sequence: G then D / P / A / C
      if (gPending) {
        gPending = false;
        if (gTimer) window.clearTimeout(gTimer);
        const lower = key.toLowerCase();
        if (lower === 'd') { e.preventDefault(); handleTabChange('dashboard'); return; }
        if (lower === 'p') { e.preventDefault(); handleTabChange('problems'); return; }
        if (lower === 'a') { e.preventDefault(); handleTabChange('analytics'); return; }
        if (lower === 'c') { e.preventDefault(); handleTabChange('contests'); return; }
      }

      if (key.toLowerCase() === 'g') {
        gPending = true;
        if (gTimer) window.clearTimeout(gTimer);
        gTimer = window.setTimeout(() => { gPending = false; }, 900);
        return;
      }

      if (key === '/') {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
        return;
      }

      if (key === '?') {
        e.preventDefault();
        setIsShortcutsOpen(prev => !prev);
        return;
      }

      if (key === '[' || key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebar();
        return;
      }

      if (key.toLowerCase() === 'd' || (e.shiftKey && key.toLowerCase() === 't')) {
        e.preventDefault();
        toggleTheme();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (gTimer) window.clearTimeout(gTimer);
    };
  }, [handleTabChange, handleToggleSidebar, toggleTheme]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setSettings(null);
    setAuthStatus('unauthenticated');
    toastInfo('Logged out', 'You have been safely signed out.');
  };

  // Load all initial application data
  const loadAllData = useCallback(async () => {
    if (authStatus !== 'authenticated') return;
    try {
      const [
        profileRes,
        platformsRes,
        statsRes,
        historyRes,
        activityRes,
        goalsRes,
        problemsRes,
        contestsRes,
        analyticsRes,
        logsRes
      ] = await Promise.all([
        api.getProfile().catch(() => null),
        api.getPlatforms().catch(() => []),
        api.getStats().catch(() => null),
        api.getStatsHistory(chartPeriod).catch(() => []),
        api.getActivity(activityPlatform).catch(() => []),
        api.getGoals().catch(() => []),
        api.getProblems(500).catch(() => []),
        api.getContests().catch(() => []),
        api.getAnalytics().catch(() => null),
        api.getSyncLogs().catch(() => [])
      ]);

      if (profileRes) {
        const u = profileRes.user || ((profileRes as any).id ? (profileRes as any) : null);
        const s = profileRes.settings || ((profileRes as any).auto_sync_interval ? (profileRes as any) : null);
        if (u) setUser(u);
        if (s) setSettings(s);
      }
      if (platformsRes) setPlatforms(platformsRes);
      if (statsRes) setOverview(statsRes);
      if (historyRes) setChartData(historyRes);
      if (activityRes) setActivityData(activityRes);
      if (goalsRes) setGoals(goalsRes);
      if (problemsRes) setRecentProblems(problemsRes);
      if (contestsRes) setContests(contestsRes);
      if (analyticsRes) {
        setDifficultyData(analyticsRes.difficulty);
        setTopicsData(analyticsRes.topics);
        setInsights(analyticsRes.insights || []);
      }
      if (logsRes) setSyncLogs(logsRes);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
    }
  }, [authStatus, chartPeriod, activityPlatform]);

  // Validate the saved session before rendering any protected app content.
  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      // Check if user is accessing an explicit public auth deep-link
      const path = typeof window !== 'undefined' ? window.location.pathname : '';
      const search = typeof window !== 'undefined' ? window.location.search : '';
      if (
        path.includes('reset-password') ||
        path.includes('verify-email') ||
        search.includes('token=') ||
        search.includes('status=')
      ) {
        if (active) setAuthStatus('unauthenticated');
        return;
      }

      try {
        const session = await api.getMe();
        if (!active) return;
        if (session && session.user) {
          setUser(session.user);
          setSettings(session.settings);
          setAuthStatus('authenticated');
          return;
        }
      } catch {
        removeAuthToken();
      }

      if (active) setAuthStatus('unauthenticated');
    };

    restoreSession();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Periodic automatic background refresh (every 2 minutes)
  useEffect(() => {
    if (authStatus !== 'authenticated') return;

    const interval = setInterval(() => {
      loadAllData();
    }, 2 * 60 * 1000);

    return () => clearInterval(interval);
  }, [authStatus, loadAllData]);

  // Auto-sync connected platforms on load if stale (>15m)
  const initialSyncRef = React.useRef(false);
  useEffect(() => {
    if (authStatus !== 'authenticated' || platforms.length === 0 || initialSyncRef.current) return;
    const connected = platforms.filter(p => p.connected);
    if (connected.length === 0) return;

    const needsSync = connected.some(p => {
      if (!p.last_synced_at) return true;
      const diffMs = Date.now() - new Date(p.last_synced_at).getTime();
      return diffMs > 15 * 60 * 1000;
    });

    if (needsSync && !isSyncing) {
      initialSyncRef.current = true;
      handleSyncAll();
    }
  }, [authStatus, platforms, isSyncing]);

  // Sync All
  const handleSyncAll = async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      await api.syncAll();
      await loadAllData();
      toastSuccess('Sync completed', 'Connected coding profiles refreshed successfully.');
    } catch (err: any) {
      const msg = err?.message || 'Sync failed';
      setSyncError(msg);
      toastError('Sync error', msg);
    } finally {
      setIsSyncing(false);
    }
  };

  // Sync Single Platform
  const handleSyncPlatform = async (platform: PlatformType) => {
    try {
      await api.syncPlatform(platform);
      await loadAllData();
      toastSuccess('Platform synced', `${platform} stats updated.`);
    } catch (err: any) {
      toastError('Sync failed', err?.message || `Could not sync ${platform}`);
      throw err;
    }
  };

  // Connect platform
  const handleConnectPlatform = async (platform: PlatformType, username: string) => {
    try {
      await api.connectPlatform(platform, username);
      await loadAllData();
      toastSuccess('Platform connected', `${platform} account @${username} linked.`);
    } catch (err: any) {
      toastError('Connection failed', err?.message || `Could not connect ${platform}`);
      throw err;
    }
  };

  // Disconnect platform
  const handleDisconnectPlatform = async (platform: PlatformType) => {
    try {
      await api.disconnectPlatform(platform);
      await loadAllData();
      toastInfo('Platform disconnected', `${platform} account removed.`);
    } catch (err: any) {
      toastError('Disconnect failed', err?.message || `Could not disconnect ${platform}`);
      throw err;
    }
  };

  // Create Goal
  const handleCreateGoal = async (goalData: any) => {
    try {
      await api.createGoal(goalData);
      await loadAllData();
      toastSuccess('Goal created', `Milestone target "${goalData.title}" set.`);
      triggerCelebration(
        'New Milestone Set!',
        `Target "${goalData.title}" is now active. Stay consistent and crush it!`,
        loginStreak.currentStreak || 1,
        null
      );
    } catch (err: any) {
      toastError('Failed to create goal', err?.message);
    }
  };

  // Delete Goal
  const handleDeleteGoal = async (id: string) => {
    try {
      await api.deleteGoal(id);
      await loadAllData();
      toastInfo('Goal removed', 'Milestone target deleted.');
    } catch (err: any) {
      toastError('Failed to delete goal', err?.message);
    }
  };

  // Update Profile
  const handleUpdateProfile = async (data: any) => {
    const res = await api.updateProfile(data);
    setUser(res.user);
    setSettings(res.settings);
    toastSuccess('Profile saved', 'Account preferences updated.');
  };

  // Modal open helpers
  const openConnectModal = (platform: PlatformType = 'leetcode') => {
    setConnectDefaultPlatform(platform);
    setIsConnectModalOpen(true);
  };

  const openPlatformDetail = (platform: PlatformType) => {
    const pData = platforms.find(p => p.platform === platform) || null;
    setSelectedDetailPlatform(pData);
    setIsPlatformDetailModalOpen(true);
  };

  // Format last synced text
  const getLastSyncedText = () => {
    let latestSync = overview?.last_synced_at || null;
    if (!latestSync && platforms && platforms.length > 0) {
      for (const p of platforms) {
        const pSync = p.last_synced_at || p.stats?.recorded_at || null;
        if (pSync && (!latestSync || pSync > latestSync)) {
          latestSync = pSync;
        }
      }
    }
    if (!latestSync) return 'Never';
    try {
      const diffSec = Math.floor((Date.now() - new Date(latestSync).getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      return `${Math.floor(diffSec / 86400)}d ago`;
    } catch {
      return 'Never';
    }
  };

  // Save public profile snapshot in localStorage for unauthenticated /@username viewing
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) return;
    const handle = deriveUsernameHandle(user);
    const totalSolved =
      overview?.total_problems ?? platforms.reduce((sum, p) => sum + (p.stats?.total_solved || 0), 0);
    const activeDays =
      overview?.active_days ?? Math.max(0, ...platforms.map(p => p.stats?.active_days || 0));
    let isPublic = true;
    try {
      isPublic = window.localStorage.getItem('codepulse_public_profile') !== 'false';
    } catch {}

    savePublicProfileSnapshot({
      handle,
      name: user.name || 'CodePulse Developer',
      headline: user.headline,
      isPublic,
      totalSolved,
      activeDays,
      loginStreak: loginStreak.currentStreak,
      bestStreak: loginStreak.bestStreak,
      platforms,
      activityData,
      difficultyData,
      topicsData,
      chartData,
      contests,
      updatedAt: new Date().toISOString()
    });
  }, [
    authStatus,
    user,
    overview,
    platforms,
    loginStreak.currentStreak,
    loginStreak.bestStreak,
    activityData,
    difficultyData,
    topicsData,
    chartData,
    contests
  ]);

  if (authStatus === 'checking') {
    return <PulseLoader />;
  }

  if (authStatus === 'unauthenticated') {
    if (publicRoute.isPublicRoute && publicRoute.handle) {
      const pubData = publicProfileState.data;
      const isLoadingPublic = publicProfileState.status === 'loading' || publicProfileState.status === 'idle';
      const isViewable = publicProfileState.status === 'loaded' && !!pubData;

      return (
        <div className="min-h-screen bg-transparent text-[var(--text)] relative" data-testid="public-profile-visitor">
          <AntigravityBackdrop />
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-6 relative z-10">
            {/* Visitor Top Bar */}
            <header className="glass-panel rounded-2xl px-4 sm:px-5 py-3 flex items-center justify-between gap-3 sticky top-3 z-30">
              <Logo size="sm" showVersion={false} showSubtitle={false} />
              <div className="flex items-center gap-2.5">
                <ThemeToggle compact />
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  data-testid="visitor-signin-cta"
                  className="liquid-btn border-chase px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold shadow-sm"
                >
                  Sign in / Create Account
                </button>
              </div>
            </header>

            {isLoadingPublic ? (
              <PageSkeleton />
            ) : isViewable && pubData ? (
              <Suspense fallback={<PageSkeleton />}>
                {publicRoute.isCard || currentTab === 'card' ? (
                  <CodePulseCardPage
                    user={pubData.user}
                    platforms={pubData.platforms}
                    overview={pubData.overview}
                    loginStreak={{
                      currentStreak: pubData.overview.current_streak || 0,
                      bestStreak: pubData.overview.longest_streak || 0,
                      lastCheckInDate: null,
                      history: [],
                      totalCheckIns: pubData.overview.current_streak || 0,
                      simulatedOffsetDays: 0
                    }}
                    onBackToProfile={() => {
                      setCurrentTab('profile');
                      navigateToPath(`/@${pubData.handle}`, 'profile');
                    }}
                  />
                ) : (
                  <ProfilePage
                    user={pubData.user}
                    platforms={pubData.platforms}
                    overview={pubData.overview}
                    activityData={pubData.activityData}
                    selectedPlatform={publicActivityPlatform}
                    onSelectPlatform={setPublicActivityPlatform}
                    difficultyData={pubData.difficultyData}
                    topicsData={pubData.topicsData}
                    chartData={pubData.chartData}
                    period={publicChartPeriod}
                    onPeriodChange={setPublicChartPeriod}
                    contests={pubData.contests}
                    loginStreak={{
                      currentStreak: pubData.overview.current_streak || 0,
                      bestStreak: pubData.overview.longest_streak || 0,
                      lastCheckInDate: null,
                      history: [],
                      totalCheckIns: pubData.overview.current_streak || 0,
                      simulatedOffsetDays: 0
                    }}
                    onRefresh={() => undefined}
                    isSyncing={false}
                    isOwner={false}
                    handleOverride={pubData.handle}
                    onOpenCardView={() => {
                      setCurrentTab('card');
                      navigateToPath(`/@${pubData.handle}/card`, 'card');
                    }}
                  />
                )}
              </Suspense>
            ) : (
              <div className="glass-panel rounded-3xl p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4">
                <h2 className="text-xl font-bold text-[var(--text)]">
                  Profile @{publicRoute.handle} not found or private
                </h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {publicProfileState.error || 'This CodePulse profile could not be found or is set to private.'}
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="liquid-btn border-chase px-4 py-2 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] text-white text-xs font-semibold"
                  >
                    Sign in / Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigateToPath('/', 'dashboard');
                      setCurrentTab('dashboard');
                    }}
                    className="liquid-btn glass-pill px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text)]"
                  >
                    Go Home
                  </button>
                </div>
              </div>
            )}
          </div>

          <AuthModal
            isOpen={isAuthModalOpen}
            allowClose={true}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={(newUser) => {
              setUser(newUser);
              setAuthStatus('authenticated');
              setIsAuthModalOpen(false);
              toastSuccess('Welcome to CodePulse', `Signed in as ${newUser.name || newUser.email}`);
            }}
          />
        </div>
      );
    }

    return (
      <div className="relative min-h-screen bg-transparent">
        <AuthModal
          isOpen
          allowClose={false}
          onClose={() => undefined}
          onSuccess={(newUser) => {
            setUser(newUser);
            setAuthStatus('authenticated');
            toastSuccess('Welcome to CodePulse', `Signed in as ${newUser.name || newUser.email}`);
          }}
        />
      </div>
    );
  }

  return (
    <div className="h-screen h-[100dvh] overflow-hidden bg-transparent text-[var(--text)] flex flex-col relative">
      <AntigravityBackdrop />
      <div className="h-full w-full flex flex-col lg:flex-row overflow-hidden relative z-10">
        {/* Sidebar: Desktop persistent iOS liquid-glass + Mobile drawer */}
        <Sidebar
          currentTab={currentTab}
          onTabChange={handleTabChange}
          user={user}
          platforms={platforms}
          lastSyncedText={getLastSyncedText()}
          isSyncing={isSyncing}
          loginStreak={loginStreak.currentStreak}
          onSync={handleSyncAll}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onCelebrateStreak={handleCelebrateStreak}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onLogout={handleLogout}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />

        {/* Main Content Column: Independently scrollable right side */}
        <div
          className={`min-w-0 w-full flex flex-col flex-1 h-full overflow-y-auto overflow-x-hidden ${
            currentTab.startsWith('prof-') || currentTab.startsWith('admin-')
              ? 'bg-[#F4F7FB] text-slate-900'
              : ''
          }`}
        >
          {/* Top Header: Sticky compact on mobile */}
          <Header
            user={user}
            lastSyncedText={getLastSyncedText()}
            isSyncing={isSyncing}
            syncError={syncError}
            onSync={handleSyncAll}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            onOpenProfile={() => handleTabChange('profile')}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            variant="mobile"
          />

          <main className="flex-1 min-w-0 w-full px-3 xs:px-4 sm:px-6 lg:px-6 xl:px-8 pt-3 xs:pt-4 sm:pt-6 content-bottom-safe">
            {/* Desktop Top Header Banner */}
            <Header
              user={user}
              lastSyncedText={getLastSyncedText()}
              isSyncing={isSyncing}
              syncError={syncError}
              loginStreak={loginStreak.currentStreak}
              onSync={handleSyncAll}
              onOpenProfile={() => handleTabChange('profile')}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
              currentTab={currentTab}
              variant="desktop"
            />

            {/* Page Views */}
            {currentTab === 'dashboard' && (
              <DashboardPage
                user={user}
                overview={overview}
                platforms={platforms}
                chartData={chartData}
                period={chartPeriod}
                onPeriodChange={setChartPeriod}
                recentProblems={recentProblems}
                insights={insights}
                goals={goals}
                loginStreak={loginStreak}
                onCelebrateStreak={handleCelebrateStreak}
                onSimulateNextDay={handleSimulateNextDay}
                onResetLoginStreak={handleResetLoginStreak}
                onNavigate={handleTabChange}
                onConnectPlatform={openConnectModal}
                onViewAllProblems={() => handleTabChange('problems')}
                onCreateGoal={() => setIsGoalModalOpen(true)}
                onViewAllGoals={() => handleTabChange('goals')}
                onDeleteGoal={handleDeleteGoal}
              />
            )}

            <Suspense fallback={<PageSkeleton />}>
              {currentTab === 'platforms' && (
                <PlatformsPage
                  platforms={platforms}
                  onConnect={openConnectModal}
                  onManage={openPlatformDetail}
                  onSyncAll={handleSyncAll}
                  isSyncing={isSyncing}
                />
              )}

              {currentTab === 'problems' && (
                <ProblemsPage
                  problems={recentProblems}
                  platforms={platforms}
                  onConnectClick={() => openConnectModal('leetcode')}
                  onSync={handleSyncAll}
                  isSyncing={isSyncing}
                />
              )}

              {currentTab === 'analytics' && (
                <AnalyticsPage
                  chartData={chartData}
                  period={chartPeriod}
                  onPeriodChange={setChartPeriod}
                  difficultyData={difficultyData}
                  topicsData={topicsData}
                  insights={insights}
                  platforms={platforms}
                  anyConnected={platforms.some(p => p.connected)}
                  onConnectClick={() => openConnectModal('leetcode')}
                />
              )}

              {currentTab === 'goals' && (
                <GoalsPage
                  goals={goals}
                  onCreateClick={() => setIsGoalModalOpen(true)}
                  onDeleteGoal={handleDeleteGoal}
                />
              )}

              {currentTab === 'contests' && (
                <ContestsPage
                  contests={contests}
                  onConnectClick={() => openConnectModal('codeforces')}
                />
              )}

              {currentTab === 'activity' && (
                <ActivityPage
                  activityData={activityData}
                  selectedPlatform={activityPlatform}
                  onSelectPlatform={setActivityPlatform}
                  overview={overview}
                  recentProblems={recentProblems}
                  onViewAllProblems={() => handleTabChange('problems')}
                />
              )}

              {currentTab === 'github' && (
                <GitHubPage user={user} />
              )}

              {(currentTab === 'profile' || currentTab === 'card') && isViewingOtherPublicProfile ? (
                <div className="space-y-4">
                  <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-mono text-[var(--muted)]">
                      Viewing public profile <strong className="text-[var(--text)]">@{publicRoute.handle}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleTabChange('profile')}
                      className="liquid-btn glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--accent)]"
                    >
                      Back to my profile
                    </button>
                  </div>
                  {publicProfileState.status === 'loading' || publicProfileState.status === 'idle' ? (
                    <PageSkeleton />
                  ) : publicProfileState.status === 'loaded' && publicProfileState.data ? (
                    publicRoute.isCard || currentTab === 'card' ? (
                      <CodePulseCardPage
                        user={publicProfileState.data.user}
                        platforms={publicProfileState.data.platforms}
                        overview={publicProfileState.data.overview}
                        loginStreak={{
                          currentStreak: publicProfileState.data.overview.current_streak || 0,
                          bestStreak: publicProfileState.data.overview.longest_streak || 0,
                          lastCheckInDate: null,
                          history: [],
                          totalCheckIns: publicProfileState.data.overview.current_streak || 0,
                          simulatedOffsetDays: 0
                        }}
                        onBackToProfile={() => {
                          setCurrentTab('profile');
                          navigateToPath(`/@${publicProfileState.data!.handle}`, 'profile');
                        }}
                      />
                    ) : (
                      <ProfilePage
                        user={publicProfileState.data.user}
                        platforms={publicProfileState.data.platforms}
                        overview={publicProfileState.data.overview}
                        activityData={publicProfileState.data.activityData}
                        selectedPlatform={publicActivityPlatform}
                        onSelectPlatform={setPublicActivityPlatform}
                        difficultyData={publicProfileState.data.difficultyData}
                        topicsData={publicProfileState.data.topicsData}
                        chartData={publicProfileState.data.chartData}
                        period={publicChartPeriod}
                        onPeriodChange={setPublicChartPeriod}
                        contests={publicProfileState.data.contests}
                        loginStreak={{
                          currentStreak: publicProfileState.data.overview.current_streak || 0,
                          bestStreak: publicProfileState.data.overview.longest_streak || 0,
                          lastCheckInDate: null,
                          history: [],
                          totalCheckIns: publicProfileState.data.overview.current_streak || 0,
                          simulatedOffsetDays: 0
                        }}
                        onRefresh={() => undefined}
                        isSyncing={false}
                        isOwner={false}
                        handleOverride={publicProfileState.data.handle}
                        onOpenCardView={() => {
                          setCurrentTab('card');
                          navigateToPath(`/@${publicProfileState.data!.handle}/card`, 'card');
                        }}
                      />
                    )
                  ) : (
                    <div className="glass-panel rounded-3xl p-8 text-center max-w-lg mx-auto space-y-3">
                      <h2 className="text-lg font-bold text-[var(--text)]">
                        Profile @{publicRoute.handle} not found or private
                      </h2>
                      <p className="text-xs text-[var(--muted)]">
                        {publicProfileState.error || 'This profile could not be found or is set to private.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleTabChange('profile')}
                        className="liquid-btn glass-pill px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text)]"
                      >
                        Back to my profile
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {currentTab === 'profile' && (
                    <ProfilePage
                      user={user}
                      platforms={platforms}
                      overview={overview}
                      activityData={activityData}
                      selectedPlatform={activityPlatform}
                      onSelectPlatform={setActivityPlatform}
                      difficultyData={difficultyData}
                      topicsData={topicsData}
                      chartData={chartData}
                      period={chartPeriod}
                      onPeriodChange={setChartPeriod}
                      contests={contests}
                      loginStreak={loginStreak}
                      onRefresh={handleSyncAll}
                      isSyncing={isSyncing}
                      initialIsPublic={settings?.is_public !== 0 && settings?.is_public !== false}
                      onOpenCardView={() => handleTabChange('card')}
                      onConnectPlatform={() => openConnectModal('leetcode')}
                    />
                  )}

                  {currentTab === 'card' && (
                    <CodePulseCardPage
                      user={user}
                      platforms={platforms}
                      overview={overview}
                      loginStreak={loginStreak}
                      onBackToProfile={() => handleTabChange('profile')}
                    />
                  )}
                </>
              )}

              {currentTab === 'leaderboard' && (
                <LeaderboardPage
                  user={user}
                  onViewMyProfile={() => handleTabChange('profile')}
                  onOpenPublicProfile={(u) => {
                    setCurrentTab('profile');
                    navigateToPath(`/@${u}`, 'profile');
                  }}
                  onConnectPlatform={() => openConnectModal('leetcode')}
                />
              )}

              {currentTab === 'assignments' && Boolean(user?.institution?.id) && (
                <StudentAssignmentsPage />
              )}

              {currentTab === 'campus-dashboard' && Boolean(user?.institution?.id) && (
                <CampusDashboardPage onNavigate={handleTabChange} />
              )}

              {currentTab === 'campus-leaderboard' && Boolean(user?.institution?.id) && (
                <CampusLeaderboardPage />
              )}

              {currentTab === 'prof-overview' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorOverviewPage onNavigate={handleTabChange} />
              )}

              {currentTab === 'prof-students' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorStudentsPage />
              )}

              {currentTab === 'prof-batches' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorBatchesPage />
              )}

              {currentTab === 'prof-assignments' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorAssignmentsPage />
              )}

              {currentTab === 'prof-analytics' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorAnalyticsPage />
              )}

              {currentTab === 'prof-leaderboard' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorLeaderboardPage />
              )}

              {currentTab === 'prof-reports' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorReportsPage />
              )}

              {currentTab === 'prof-settings' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorSettingsPage />
              )}

              {currentTab === 'admin-institutions' && user?.role === 'super_admin' && (
                <AdminInstitutionsPage />
              )}

              {currentTab === 'admin-health' && user?.role === 'super_admin' && (
                <AdminSystemHealthPage />
              )}

              {currentTab === 'settings' && (
                <SettingsPage
                  user={user}
                  settings={settings}
                  platforms={platforms}
                  syncLogs={syncLogs}
                  onUpdateProfile={handleUpdateProfile}
                  onDisconnectPlatform={handleDisconnectPlatform}
                  onConnectPlatform={openConnectModal}
                  onLogout={handleLogout}
                  onOpenPublicProfile={(u) => {
                    setCurrentTab('profile');
                    navigateToPath(`/@${u}`, 'profile');
                  }}
                />
              )}
            </Suspense>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (< lg) */}
      <MobileBottomNav
        currentTab={currentTab}
        onTabChange={handleTabChange}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
      />

      {/* Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={handleTabChange}
        onSync={handleSyncAll}
        onCreateGoal={() => setIsGoalModalOpen(true)}
        onConnectPlatform={() => openConnectModal('leetcode')}
      />

      {/* Interactive Modals */}
      <ConnectModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        defaultPlatform={connectDefaultPlatform}
        onConnect={handleConnectPlatform}
        onSuccess={loadAllData}
      />

      <CreateGoalModal
        isOpen={isGoalModalOpen}
        onClose={() => setIsGoalModalOpen(false)}
        onCreate={handleCreateGoal}
      />

      <PlatformDetailModal
        isOpen={isPlatformDetailModalOpen}
        onClose={() => setIsPlatformDetailModalOpen(false)}
        platformData={selectedDetailPlatform}
        onSync={handleSyncPlatform}
        onDisconnect={handleDisconnectPlatform}
        onVerify={(platform) => {
          setIsPlatformDetailModalOpen(false);
          openConnectModal(platform);
        }}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(newUser) => {
          setUser(newUser);
          setAuthStatus('authenticated');
          loadAllData();
        }}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <MainAppContent />
      </ToastProvider>
    </ThemeProvider>
  );
};
