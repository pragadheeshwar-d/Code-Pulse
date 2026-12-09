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
  PlatformType,
  VerificationChallengeData,
  VerificationStatusData,
  LeaderboardCategory,
  LeaderboardOverview,
  LeaderboardRankingsResponse,
  LeaderboardMyRanking,
  LeaderboardDeveloperDetail,
  LeaderboardHistoryResponse,
  FullSettingsData,
  EducationEntry,
  SocialLinkEntry,
  SocialLinkPlatform,
  NotificationPreferences,
  SecurityInfoResponse
} from '../types';

const rawApiBase = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api';
const API_BASE = rawApiBase.replace(/\/+$/, '');
const TOKEN_KEY = 'codepulse_session_token';
const LEGACY_TOKEN_KEY = 'codepulse_token';

export function getAuthToken(): string | null {
  // Keep credentials only for the active browser session. Opening CodePulse in a
  // new session will therefore present the sign-in screen before any dashboard
  // data is rendered.
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
  // A previous version stored tokens persistently. Remove it so it cannot
  // silently bypass the sign-in screen after this update.
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

export function removeAuthToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

import { authClient } from '../lib/auth-client';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {})
  };

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers
  });

  if (res.status === 204) {
    return {} as T;
  }

  const rawText = await res.text().catch(() => '');
  let json: any = null;
  if (rawText) {
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }
  }

  if (!res.ok || (json && json.success === false)) {
    let errMsg = json?.error || json?.message || '';
    if (!errMsg) {
      if (rawText.includes('Internal Server Error')) {
        errMsg = 'Server encountered an issue connecting to this platform profile. Please verify the handle and ensure profile is public.';
      } else {
        errMsg = rawText.trim() || `Request failed with status ${res.status}`;
      }
    }
    if (errMsg.toLowerCase().includes('invalid username') || errMsg.toLowerCase().includes('not found')) {
      errMsg = `${errMsg}. Please ensure the handle is spelled correctly and public on the platform.`;
    }
    throw new Error(errMsg);
  }

  if (json !== null) {
    return json.data !== undefined ? json.data : json;
  }

  return rawText as unknown as T;
}

export const api = {
  // Authentication
  login: (data: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  register: (data: { name: string; email: string; password: string; headline?: string }) =>
    request<{ token: string; user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getMe: () => request<{ user: UserProfile; settings: UserSettings }>('/auth/me'),

  logout: async () => {
    removeAuthToken();
    try {
      await authClient.signOut();
    } catch {}
    return request<{ success: boolean; message: string }>('/auth/logout', { method: 'POST' }).catch(() => {});
  },

  // Profile
  getProfile: () => request<{ user: UserProfile; settings: UserSettings }>('/profile'),
  updateProfile: (data: Partial<UserProfile & UserSettings>) =>
    request<{ user: UserProfile; settings: UserSettings }>('/profile', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  getPublicProfile: (handle: string, params?: { period?: string; platform?: string }) => {
    const clean = handle.replace(/^@+/, '');
    const qs = new URLSearchParams();
    if (params?.period) qs.set('period', params.period);
    if (params?.platform && params.platform !== 'all') qs.set('platform', params.platform);
    const queryStr = qs.toString();
    return request<{
      handle: string;
      isPublic: boolean;
      user: UserProfile & { image?: string | null };
      platforms: PlatformCardData[];
      overview: DashboardOverview;
      activityData: HeatmapDay[];
      difficultyData: DifficultyData;
      topicsData: TopicData[];
      chartData: ChartPoint[];
      contests: ContestRecord[];
    }>(`/public/profile/${encodeURIComponent(clean)}${queryStr ? `?${queryStr}` : ''}`);
  },

  // Platforms
  getPlatforms: () => request<PlatformCardData[]>('/platforms'),
  connectPlatform: (platform: PlatformType, username: string) =>
    request<{ account: any; syncResult: any }>('/platforms/connect', {
      method: 'POST',
      body: JSON.stringify({ platform, username })
    }),
  disconnectPlatform: (platform: PlatformType) =>
    request<{ removed: boolean }>(`/platforms/${platform}`, {
      method: 'DELETE'
    }),

  // Ownership Verification Challenges
  startVerification: (platform: PlatformType, username: string) =>
    request<VerificationChallengeData>('/profiles/verification/start', {
      method: 'POST',
      body: JSON.stringify({ platform, username })
    }),
  confirmVerification: (platform: PlatformType, token?: string) =>
    request<{ verified: boolean; message?: string; account?: any; stats?: any }>('/profiles/verification/confirm', {
      method: 'POST',
      body: JSON.stringify({ platform, token })
    }),
  getVerificationStatus: (platform: PlatformType) =>
    request<VerificationStatusData>(`/profiles/verification/status?platform=${platform}`),
  resendVerification: (platform: PlatformType) =>
    request<VerificationChallengeData>('/profiles/verification/resend', {
      method: 'POST',
      body: JSON.stringify({ platform })
    }),
  cancelVerification: (platform: PlatformType) =>
    request<{ cancelled: boolean }>('/profiles/verification/cancel', {
      method: 'POST',
      body: JSON.stringify({ platform })
    }),

  syncAll: () => request<Record<PlatformType, { success: boolean; error?: string }>>('/sync', { method: 'POST' }),
  syncPlatform: (platform: PlatformType) => request<{ success: boolean; data?: any }>(`/sync/${platform}`, { method: 'POST' }),

  // Stats & Visualizations
  getStats: () => request<DashboardOverview>('/stats'),
  getStatsHistory: (period: string = '30d') => request<ChartPoint[]>(`/stats/history?period=${period}`),
  getProblems: (limit: number = 500) => request<RecentProblem[]>(`/problems?limit=${limit}`),
  getAtCoderProblemCategories: () =>
    request<{ total: number; categories: Array<{ category: string; count: number }> }>('/problems/atcoder-categories'),
  getActivity: (platform?: string) => request<HeatmapDay[]>(`/activity${platform && platform !== 'all' ? `?platform=${platform}` : ''}`),

  // Goals
  getGoals: () => request<Goal[]>('/goals'),
  createGoal: (data: Omit<Goal, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'status' | 'current' | 'progress_percentage'>) =>
    request<Goal>('/goals', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  deleteGoal: (id: string) => request<{ deleted: boolean }>(`/goals/${id}`, { method: 'DELETE' }),

  // Contests & Analytics
  getContests: () => request<ContestRecord[]>('/contests'),
  getAnalytics: () => request<{ difficulty: DifficultyData; topics: TopicData[]; insights: string[] }>('/analytics'),
  getSyncLogs: () => request<SyncLog[]>('/sync-logs'),

  // Dedicated Domain Endpoints
  getStreaks: () => request<any>('/streaks'),
  getProgress: (period: string = '30d') => request<any>(`/progress?period=${period}`),
  getLeetCode: () => request<any>('/leetcode'),
  getCodeChef: () => request<any>('/codechef'),
  getGFG: () => request<any>('/gfg'),
  getCodeforces: () => request<any>('/codeforces'),
  getAtCoder: () => request<any>('/atcoder'),
  getGitHub: (username?: string) => request<any>(`/github${username ? `?username=${username}` : ''}`),
  connectGitHub: (username: string) =>
    request<any>('/github/connect', {
      method: 'POST',
      body: JSON.stringify({ username })
    }),
  disconnectGitHub: () =>
    request<{ disconnected: boolean }>('/github', {
      method: 'DELETE'
    }),

  // Leaderboard
  getLeaderboardOverview: () => request<LeaderboardOverview>('/leaderboard/overview'),
  getLeaderboardRankings: (
    category: LeaderboardCategory,
    params: Record<string, string | number | boolean | undefined> = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') {
        qs.set(k, String(v));
      }
    });
    const queryStr = qs.toString();
    const endpointMap: Record<LeaderboardCategory, string> = {
      global: '/leaderboard/global',
      monthly: '/leaderboard/monthly',
      streaks: '/leaderboard/streaks',
      problems: '/leaderboard/problems',
      contests: '/leaderboard/contests',
      improved: '/leaderboard/improved',
      friends: '/leaderboard/friends'
    };
    return request<LeaderboardRankingsResponse>(
      `${endpointMap[category]}${queryStr ? `?${queryStr}` : ''}`
    );
  },
  getLeaderboardMe: () => request<LeaderboardMyRanking>('/leaderboard/me'),
  getLeaderboardDeveloper: (username: string) =>
    request<LeaderboardDeveloperDetail>(`/leaderboard/developer/${encodeURIComponent(username)}`),
  getLeaderboardHistory: (username: string, range: '7d' | '30d' | '90d' | 'all' = '30d') =>
    request<LeaderboardHistoryResponse>(
      `/leaderboard/history/${encodeURIComponent(username)}?range=${range}`
    ),
  followDeveloper: (username: string) =>
    request<{ followed: boolean; username: string }>(
      `/leaderboard/follow/${encodeURIComponent(username)}`,
      { method: 'POST' }
    ),
  unfollowDeveloper: (username: string) =>
    request<{ followed: boolean }>(
      `/leaderboard/follow/${encodeURIComponent(username)}`,
      { method: 'DELETE' }
    ),
  updateLeaderboardPreferences: (data: {
    country?: string | null;
    college?: string | null;
    username?: string | null;
    visibility?: 'public' | 'private';
    show_in_global?: boolean;
    show_in_college?: boolean;
  }) =>
    request<LeaderboardMyRanking>('/leaderboard/preferences', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  refreshLeaderboard: () =>
    request<{ usersProcessed: number; calculatedAt: string }>('/leaderboard/refresh', {
      method: 'POST'
    }),

  // Profile Settings (9 Sections)
  getFullSettings: () => request<FullSettingsData>('/settings/all'),
  checkUsernameAvailability: (username: string) =>
    request<{ available: boolean; username: string; reason: string }>(
      `/settings/username/check?username=${encodeURIComponent(username)}`
    ),
  updatePersonalSettings: (data: {
    name: string;
    username?: string | null;
    bio?: string;
    location?: string;
    website?: string;
    dob?: string;
    show_dob?: boolean;
  }) =>
    request<any>('/settings/personal', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  uploadProfilePhoto: (image: string) =>
    request<{ image: string }>('/settings/photo', {
      method: 'POST',
      body: JSON.stringify({ image })
    }),
  removeProfilePhoto: () =>
    request<{ image: null }>('/settings/photo', {
      method: 'DELETE'
    }),
  updateProfessionalSettings: (data: {
    profession?: string;
    organization?: string;
    industry?: string;
    interests?: string[];
  }) =>
    request<{ profession: string; organization: string; industry: string; interests: string[] }>(
      '/settings/professional',
      {
        method: 'PATCH',
        body: JSON.stringify(data)
      }
    ),
  createEducation: (data: Omit<EducationEntry, 'id' | 'user_id'>) =>
    request<EducationEntry>('/settings/education', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateEducation: (id: string, data: Omit<EducationEntry, 'id' | 'user_id'>) =>
    request<EducationEntry>(`/settings/education/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  deleteEducation: (id: string) =>
    request<{ deleted: boolean }>(`/settings/education/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  createSocialLink: (data: { platform: SocialLinkPlatform; label?: string; url: string }) =>
    request<SocialLinkEntry>('/settings/social-links', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateSocialLink: (id: string, data: { platform: SocialLinkPlatform; label?: string; url: string }) =>
    request<SocialLinkEntry>(`/settings/social-links/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  deleteSocialLink: (id: string) =>
    request<{ deleted: boolean }>(`/settings/social-links/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  requestEmailChange: (new_email: string) =>
    request<{ pending_email: string; expires_at: string; message: string }>('/settings/email/request-change', {
      method: 'POST',
      body: JSON.stringify({ new_email })
    }),
  verifyEmailChange: (token: string) =>
    request<{ email: string; email_verified: boolean }>('/settings/email/verify', {
      method: 'POST',
      body: JSON.stringify({ token })
    }),
  updateVisibilitySettings: (data: Partial<FullSettingsData['visibility']>) =>
    request<{ updated: boolean }>('/settings/visibility', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  getSecurityInfo: () => request<SecurityInfoResponse>('/settings/security'),
  changePassword: (data: { current_password?: string; new_password: string }) =>
    request<{ updated: boolean; revoked_other_sessions?: number }>('/settings/security/change-password', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  revokeSession: (id: string) =>
    request<{ revoked: boolean }>(`/settings/security/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  logoutAllDevices: () =>
    request<{ revoked_sessions: number }>('/settings/security/logout-all', {
      method: 'POST',
      body: JSON.stringify({ confirm: true })
    }),
  updateNotificationPreferences: (data: Partial<NotificationPreferences>) =>
    request<{ updated: boolean }>('/settings/notifications', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  exportAccountData: () => request<any>('/settings/export'),
  deleteAccount: (data: { confirmation: string; password?: string }) =>
    request<{ deleted: boolean }>('/settings/delete-account', {
      method: 'POST',
      body: JSON.stringify(data)
    })
};
