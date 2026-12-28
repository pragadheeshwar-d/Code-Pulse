import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import type { SyncEligibility, SyncJobStatusResponse } from './services/api';
import { Sidebar, NavItem } from './components/Sidebar';
import { Header } from './components/Header';
const ConnectModal = lazy(() => import('./components/ConnectModal').then(m => ({ default: m.ConnectModal })));
const CreateGoalModal = lazy(() => import('./components/CreateGoalModal').then(m => ({ default: m.CreateGoalModal })));
const PlatformDetailModal = lazy(() => import('./components/PlatformDetailModal').then(m => ({ default: m.PlatformDetailModal })));
const AuthModal = lazy(() => import('./components/AuthModal').then(m => ({ default: m.AuthModal })));
const MobileBottomNav = lazy(() => import('./components/MobileBottomNav').then(m => ({ default: m.MobileBottomNav })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then(m => ({ default: m.CommandPalette })));
import { ToastProvider, useToast } from './components/Toast';
import { AntigravityBackdrop } from './components/AntigravityBackdrop';
import { ThemeProvider, useTheme } from './utils/theme';
const KeyboardShortcutsModal = lazy(() => import('./components/KeyboardShortcutsModal').then(m => ({ default: m.KeyboardShortcutsModal })));
import { PulseLoader } from './components/PulseLoader';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingBanner } from './components/OnboardingBanner';
const SuperAdminMfaGate = lazy(() => import('./components/admin/SuperAdminMfaGate').then(m => ({ default: m.SuperAdminMfaGate })));
import { Logo } from './components/Logo';
import { ThemeToggle } from './components/ThemeToggle';
import { deriveUsernameHandle } from './utils/profile';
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
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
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
const StudentCoursesPage = lazy(() => import('./pages/StudentCoursesPage').then(m => ({ default: m.StudentCoursesPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })));
const CampusDashboardPage = lazy(() => import('./pages/CampusDashboardPage').then(m => ({ default: m.CampusDashboardPage })));
const CampusLeaderboardPage = lazy(() => import('./pages/CampusLeaderboardPage').then(m => ({ default: m.CampusLeaderboardPage })));
const ProfessorOverviewPage = lazy(() => import('./pages/professor/ProfessorOverviewPage').then(m => ({ default: m.ProfessorOverviewPage })));
const ProfessorStudentsPage = lazy(() => import('./pages/professor/ProfessorStudentsPage').then(m => ({ default: m.ProfessorStudentsPage })));
const ProfessorBatchesPage = lazy(() => import('./pages/professor/ProfessorBatchesPage').then(m => ({ default: m.ProfessorBatchesPage })));
const ProfessorCoursesPage = lazy(() => import('./pages/professor/ProfessorCoursesPage').then(m => ({ default: m.ProfessorCoursesPage })));
const ProfessorEvaluationsPage = lazy(() => import('./pages/professor/ProfessorEvaluationsPage').then(m => ({ default: m.ProfessorEvaluationsPage })));
const ProfessorAnnouncementsPage = lazy(() => import('./pages/professor/ProfessorAnnouncementsPage').then(m => ({ default: m.ProfessorAnnouncementsPage })));
const ProfessorDepartmentsPage = lazy(() => import('./pages/professor/ProfessorDepartmentsPage').then(m => ({ default: m.ProfessorDepartmentsPage })));
const ProfessorAssignmentsPage = lazy(() => import('./pages/professor/ProfessorAssignmentsPage').then(m => ({ default: m.ProfessorAssignmentsPage })));
const ProfessorAnalyticsPage = lazy(() => import('./pages/professor/ProfessorAnalyticsPage').then(m => ({ default: m.ProfessorAnalyticsPage })));
const ProfessorLeaderboardPage = lazy(() => import('./pages/professor/ProfessorLeaderboardPage').then(m => ({ default: m.ProfessorLeaderboardPage })));
const ProfessorReportsPage = lazy(() => import('./pages/professor/ProfessorReportsPage').then(m => ({ default: m.ProfessorReportsPage })));
const ProfessorSettingsPage = lazy(() => import('./pages/professor/ProfessorSettingsPage').then(m => ({ default: m.ProfessorSettingsPage })));
const AdminInstitutionsPage = lazy(() => import('./pages/admin/AdminInstitutionsPage').then(m => ({ default: m.AdminInstitutionsPage })));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })));
const AdminOperationsPage = lazy(() => import('./pages/admin/AdminOperationsPage').then(m => ({ default: m.AdminOperationsPage })));
const AdminSecurityAuditPage = lazy(() => import('./pages/admin/AdminSecurityAuditPage').then(m => ({ default: m.AdminSecurityAuditPage })));
const AdminConfigurationPage = lazy(() => import('./pages/admin/AdminConfigurationPage').then(m => ({ default: m.AdminConfigurationPage })));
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
import { getBrowserCache, setBrowserCache } from './utils/browserCache';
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
  courses: '/student/courses',
  notifications: '/student/notifications',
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
  'prof-courses': '/professor/courses',
  'prof-evaluations': '/professor/evaluations',
  'prof-announcements': '/professor/announcements',
  'prof-departments': '/professor/departments',
  'prof-analytics': '/professor/analytics',
  'prof-leaderboard': '/professor/leaderboard',
  'prof-reports': '/professor/reports',
  'prof-settings': '/professor/settings',
  'admin-institutions': '/admin/institutions',
  'admin-health': '/admin/health',
  'admin-dashboard': '/admin/dashboard',
  'admin-users': '/admin/users',
  'admin-operations': '/admin/operations',
  'admin-security': '/admin/security',
  'admin-config': '/admin/configuration'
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
  if (lower.startsWith('profile/') || lower.startsWith('u/')) {
    const prefix = lower.startsWith('profile/') ? 'profile/' : 'u/';
    const parts = path.slice(prefix.length).split('/');
    const handle = parts[0] || null;
    const isCard = parts[1]?.toLowerCase() === 'card';
    return { isPublicRoute: !!handle, handle, isCard };
  }
  return { isPublicRoute: false, handle: null, isCard: false };
};

const getTabFromPathname = (): NavItem => {
  if (typeof window === 'undefined') return 'dashboard';
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if ((path.startsWith('@') || path.startsWith('profile/') || path.startsWith('u/')) && path.endsWith('/card')) return 'card';
  if (path.startsWith('@') || path === 'profile' || path.startsWith('profile/') || path.startsWith('u/')) return 'profile';
  const pathWithoutStudentPrefix = path.startsWith('student/') ? path.slice('student/'.length) : path;
  if (path === 'professor/dashboard') return 'prof-overview';
  const mappedNav = (Object.entries(NAV_TO_PATH) as [NavItem, string][]).find(
    ([, p]) => p.replace(/^\/+|\/+$/g, '').toLowerCase() === path
  );
  if (mappedNav) return mappedNav[0];
  if (VALID_NAV_ITEMS.includes(pathWithoutStudentPrefix as NavItem)) {
    return pathWithoutStudentPrefix as NavItem;
  }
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
  const [mfaStatus, setMfaStatus] = useState<{
    isSuperAdmin: boolean;
    mfaRequired: boolean;
    mfaEnrolled: boolean;
    mfaVerified: boolean;
    reauthenticated: boolean;
  } | null>(null);
  const [reauthCode, setReauthCode] = useState('');
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthLoading, setReauthLoading] = useState(false);

  const refreshMfaStatus = useCallback(async () => {
    try {
      const s = await api.mfa.getStatus();
      setMfaStatus(s);
    } catch {
      setMfaStatus({
        isSuperAdmin: true,
        mfaRequired: true,
        mfaEnrolled: false,
        mfaVerified: false,
        reauthenticated: false
      });
    }
  }, []);

  useEffect(() => {
    if (authStatus === 'authenticated' && user?.role === 'super_admin') {
      refreshMfaStatus();
    } else {
      setMfaStatus(null);
    }
  }, [authStatus, user?.role, refreshMfaStatus]);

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
  const [syncEligibility, setSyncEligibility] = useState<SyncEligibility | null>(null);
  const [activeSyncJob, setActiveSyncJob] = useState<SyncJobStatusResponse | null>(null);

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
  const loadAllData = useCallback(async (forceRefresh = false) => {
    if (authStatus !== 'authenticated') return;
    try {
      const cacheKey = `dashboard:${chartPeriod}:${activityPlatform}`;
      const cachedUserId = user?.id || 'current';
      if (!forceRefresh) {
        const l1 = await getBrowserCache<any>(cacheKey, cachedUserId).catch(() => null);
        if (l1?.entry?.data) {
          const d = l1.entry.data;
          if (d.profile?.user) setUser(d.profile.user);
          if (d.profile?.settings) setSettings(d.profile.settings);
          if (d.platformSummaries) setPlatforms(d.platformSummaries);
          if (d.codingSummary) setOverview(d.codingSummary);
          if (d.chartHistory) setChartData(d.chartHistory);
          if (d.activity) setActivityData(d.activity);
          if (d.goalsSummary?.items) setGoals(d.goalsSummary.items);
          if (d.recentActivity) setRecentProblems(d.recentActivity);
          if (d.analytics) {
            setDifficultyData(d.analytics.difficulty);
            setTopicsData(d.analytics.topics);
            setInsights(d.analytics.insights || []);
          }
          if (d.contests) {
            setContests(d.contests);
          }
          if (!l1.isStale && Array.isArray(d.contests)) {
            return;
          }
        }
      }

      const [summary, contestsRes, logsRes] = await Promise.all([
        api.getDashboardSummary(chartPeriod, activityPlatform).catch(() => null),
        api.getContests().catch(() => []),
        api.getSyncLogs().catch(() => [])
      ]);

      if (summary) {
        const u = summary.profile?.user || null;
        const s = summary.profile?.settings || null;
        if (u) setUser(u);
        if (s) setSettings(s);
        if (summary.platformSummaries) setPlatforms(summary.platformSummaries);
        if (summary.codingSummary) setOverview(summary.codingSummary);
        if (summary.chartHistory) setChartData(summary.chartHistory);
        if (summary.activity) setActivityData(summary.activity);
        if (summary.goalsSummary?.items) setGoals(summary.goalsSummary.items);
        if (summary.recentActivity) setRecentProblems(summary.recentActivity);
        if (summary.analytics) {
          setDifficultyData(summary.analytics.difficulty);
          setTopicsData(summary.analytics.topics);
          setInsights(summary.analytics.insights || []);
        }
        if (summary.contests) setContests(summary.contests);
        const ownerId = u?.id || cachedUserId;
        await setBrowserCache(cacheKey, ownerId, summary, 5 * 60 * 1000).catch(() => {});
      }
      if (contestsRes) setContests(contestsRes);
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

  const refreshSyncEligibility = useCallback(async () => {
    if (authStatus !== 'authenticated') {
      setSyncEligibility(null);
      return;
    }
    try {
      const elig = await api.getSyncEligibility();
      setSyncEligibility(elig);
    } catch {
      // Non-fatal
    }
  }, [authStatus]);

  useEffect(() => {
    void refreshSyncEligibility();
  }, [refreshSyncEligibility]);

  // Sync All (manual trigger only — never auto-triggered on page load)
  const handleSyncAll = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const results = await api.syncAll((job) => setActiveSyncJob(job));
      await loadAllData(true);
      await refreshSyncEligibility();
      const entries = Object.entries(results || {});
      const failed = entries.filter(([, r]) => !r?.success);
      if (failed.length > 0 && failed.length < entries.length) {
        toastInfo('Sync partially completed', `${entries.length - failed.length} updated, ${failed.length} failed.`);
      } else if (failed.length === entries.length && entries.length > 0) {
        toastError('Sync failed', failed[0][1]?.error || 'All platform syncs failed.');
      } else {
        toastSuccess('Sync completed', 'Connected coding profiles refreshed successfully.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Sync failed';
      setSyncError(msg);
      toastError('Sync error', msg);
      await refreshSyncEligibility();
    } finally {
      setIsSyncing(false);
    }
  };

  // Sync Single Platform
  const handleSyncPlatform = async (platform: PlatformType) => {
    try {
      await api.syncPlatform(platform);
      await loadAllData(true);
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
      await loadAllData(true);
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
      await loadAllData(true);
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
      await loadAllData(true);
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
      await loadAllData(true);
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
              <ErrorBoundary><Suspense fallback={<PageSkeleton />}>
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
              </Suspense></ErrorBoundary>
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

          <Suspense fallback={null}>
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
          </Suspense>
        </div>
      );
    }

    return (
      <div className="relative min-h-screen bg-transparent">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <main id="main-content" tabIndex={-1}>
          <Suspense fallback={<div className="min-h-screen bg-[var(--bg)] p-8"><PageSkeleton /></div>}>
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
          </Suspense>
        </main>
      </div>
    );
  }

  if (authStatus === 'authenticated' && user?.role === 'super_admin') {
    if (!mfaStatus) {
      return (
        <div className="min-h-screen bg-[var(--bg)] p-8">
          <PageSkeleton />
        </div>
      );
    }
    if (!mfaStatus.mfaEnrolled || !mfaStatus.mfaVerified) {
      return (
        <Suspense fallback={<div className="min-h-screen bg-[var(--bg)] p-8"><PageSkeleton /></div>}>
          <SuperAdminMfaGate
            mode={mfaStatus.mfaEnrolled ? 'verify' : 'enroll'}
            userEmail={user.email}
            onCompleted={refreshMfaStatus}
            onLogout={handleLogout}
          />
        </Suspense>
      );
    }
  }

  return (
    <div className="h-screen h-[100dvh] overflow-hidden bg-transparent text-[var(--text)] flex flex-col relative">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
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
        <div className="min-w-0 w-full flex flex-col flex-1 h-full overflow-y-auto overflow-x-hidden bg-[var(--bg)]/40 text-[var(--text)]">
          {/* Top Header: Sticky compact on mobile */}
          <Header
            user={user}
            lastSyncedText={getLastSyncedText()}
            isSyncing={isSyncing}
            syncError={syncError}
            syncEligibility={syncEligibility}
            onRefreshEligibility={refreshSyncEligibility}
            onSync={handleSyncAll}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            onOpenProfile={() => handleTabChange('profile')}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            variant="mobile"
          />

          <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 w-full px-3 xs:px-4 sm:px-6 lg:px-6 xl:px-8 pt-3 xs:pt-4 sm:pt-6 content-bottom-safe focus:outline-none">
            {/* Desktop Top Header Banner */}
            <Header
              user={user}
              lastSyncedText={getLastSyncedText()}
              isSyncing={isSyncing}
              syncError={syncError}
              syncEligibility={syncEligibility}
              onRefreshEligibility={refreshSyncEligibility}
              loginStreak={loginStreak.currentStreak}
              onSync={handleSyncAll}
              onOpenProfile={() => handleTabChange('profile')}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
              currentTab={currentTab}
              variant="desktop"
            />

            {user?.role === 'super_admin' && mfaStatus && !mfaStatus.reauthenticated && (
              <div className="mb-4 px-4 py-2.5 rounded-xl bg-[var(--warm-muted)] border border-[var(--warm)]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text)]">
                  Step-up reauthentication required for sensitive administrative mutations.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReauthError(null);
                    setReauthCode('');
                    setReauthOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white font-semibold"
                >
                  Verify TOTP Now
                </button>
              </div>
            )}

            {reauthOpen && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setReauthError(null);
                    setReauthLoading(true);
                    try {
                      await api.mfa.reauth(reauthCode.trim());
                      setReauthOpen(false);
                      setReauthCode('');
                      await refreshMfaStatus();
                    } catch (err: any) {
                      setReauthError(err?.message || 'Reauthentication failed.');
                    } finally {
                      setReauthLoading(false);
                    }
                  }}
                  className="w-full max-w-sm glass-panel rounded-2xl border border-[var(--border)] p-5 space-y-3 bg-[var(--surface)]"
                >
                  <h3 className="text-sm font-bold">Sensitive Action Reauthentication</h3>
                  <p className="text-xs text-[var(--muted)]">Enter a fresh 6-digit authenticator code to unlock sensitive mutations.</p>
                  {reauthError && <p className="text-xs text-[var(--danger)]">{reauthError}</p>}
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={reauthCode}
                    onChange={(e) => setReauthCode(e.target.value)}
                    placeholder="000000"
                    className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setReauthOpen(false)} className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border)]">
                      Cancel
                    </button>
                    <button type="submit" disabled={reauthLoading} className="px-3 py-1.5 text-xs rounded-lg bg-[var(--accent)] text-white font-semibold">
                      {reauthLoading ? 'Verifying...' : 'Confirm'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Page Views */}
            {currentTab === 'dashboard' && (
              <>
                {authStatus === 'authenticated' && (
                  <OnboardingBanner
                    hasConnectedPlatform={platforms.some(p => p.connected)}
                    onConnectPlatform={() => openConnectModal('leetcode')}
                    onOpenInstitution={() => handleTabChange('campus-dashboard')}
                    onOpenProfile={() => handleTabChange('profile')}
                  />
                )}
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
              </>
            )}

            <Suspense fallback={<PageSkeleton />}>
              {currentTab === 'platforms' && (
                <PlatformsPage
                  platforms={platforms}
                  onConnect={openConnectModal}
                  onManage={openPlatformDetail}
                  onSyncAll={handleSyncAll}
                  isSyncing={isSyncing}
                  syncEligibility={syncEligibility}
                  activeSyncJob={activeSyncJob}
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

              {currentTab === 'campus-dashboard' && (
                <CampusDashboardPage onNavigate={handleTabChange} />
              )}

              {currentTab === 'courses' && (
                <StudentCoursesPage onGoToInstitution={() => handleTabChange('campus-dashboard')} />
              )}

              {currentTab === 'notifications' && (
                <NotificationsPage onNavigate={(link) => {
                  if (link.includes('institution')) handleTabChange('campus-dashboard');
                  else if (link.includes('assignment')) handleTabChange('assignments');
                  else handleTabChange('dashboard');
                }} />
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

              {currentTab === 'prof-departments' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorDepartmentsPage />
              )}

              {currentTab === 'prof-courses' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorCoursesPage />
              )}

              {currentTab === 'prof-assignments' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorAssignmentsPage />
              )}

              {currentTab === 'prof-evaluations' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorEvaluationsPage />
              )}

              {currentTab === 'prof-announcements' && (user?.role === 'professor' || user?.role === 'super_admin') && (
                <ProfessorAnnouncementsPage />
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

              {currentTab === 'admin-dashboard' && user?.role === 'super_admin' && (
                <AdminDashboardPage />
              )}

              {currentTab === 'admin-institutions' && user?.role === 'super_admin' && (
                <AdminInstitutionsPage />
              )}

              {currentTab === 'admin-users' && user?.role === 'super_admin' && (
                <AdminUsersPage />
              )}

              {currentTab === 'admin-operations' && user?.role === 'super_admin' && (
                <AdminOperationsPage />
              )}

              {currentTab === 'admin-security' && user?.role === 'super_admin' && (
                <AdminSecurityAuditPage />
              )}

              {currentTab === 'admin-config' && user?.role === 'super_admin' && (
                <AdminConfigurationPage />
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

      {/* Mobile Bottom Navigation Bar & Lazy Modals */}
      <Suspense fallback={null}>
        <MobileBottomNav
          currentTab={currentTab}
          onTabChange={handleTabChange}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        {isCommandPaletteOpen && (
          <CommandPalette
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            onNavigate={handleTabChange}
            onSync={handleSyncAll}
            onCreateGoal={() => setIsGoalModalOpen(true)}
            onConnectPlatform={() => openConnectModal('leetcode')}
          />
        )}

        {isConnectModalOpen && (
          <ConnectModal
            isOpen={isConnectModalOpen}
            onClose={() => setIsConnectModalOpen(false)}
            defaultPlatform={connectDefaultPlatform}
            platforms={platforms}
            onConnect={handleConnectPlatform}
            onSuccess={() => loadAllData(true)}
          />
        )}

        {isGoalModalOpen && (
          <CreateGoalModal
            isOpen={isGoalModalOpen}
            onClose={() => setIsGoalModalOpen(false)}
            onCreate={handleCreateGoal}
          />
        )}

        {isPlatformDetailModalOpen && (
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
        )}

        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={(newUser) => {
              setUser(newUser);
              setAuthStatus('authenticated');
              loadAllData();
            }}
          />
        )}

        {isShortcutsOpen && (
          <KeyboardShortcutsModal
            isOpen={isShortcutsOpen}
            onClose={() => setIsShortcutsOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ErrorBoundary>
          <MainAppContent />
        </ErrorBoundary>
      </ToastProvider>
    </ThemeProvider>
  );
};
