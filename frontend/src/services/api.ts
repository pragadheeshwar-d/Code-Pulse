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
  PracticeDashboardSummary,
  PracticeRecommendationsResponse,
  PracticePatternsResponse,
  PracticeCollection,
  PracticeProblem,
  PracticeStatus,
  CatalogCoverageReport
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

  // Smart Practice Hub
  getPracticeSummary: () => request<PracticeDashboardSummary>('/practice/summary'),
  getPracticeRecommendations: () => request<PracticeRecommendationsResponse>('/practice/recommendations'),
  getPracticePatterns: () => request<PracticePatternsResponse>('/practice/patterns'),
  getPracticePatternProblems: (
    slug: string,
    params: Record<string, string | number | undefined> = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    const queryStr = qs.toString();
    return request<{
      items: PracticeProblem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/practice/patterns/${encodeURIComponent(slug)}/problems${queryStr ? `?${queryStr}` : ''}`);
  },
  getPracticeCollections: (type: 'problem_set' | 'interview') =>
    request<PracticeCollection[]>(`/practice/collections?type=${type}`),
  getPracticeCollectionProblems: (
    slug: string,
    params: Record<string, string | number | undefined> = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    const queryStr = qs.toString();
    return request<{
      items: PracticeProblem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
      facets: { topics: string[]; patterns: Array<{ slug: string; name: string }> };
    }>(`/practice/collections/${encodeURIComponent(slug)}/problems${queryStr ? `?${queryStr}` : ''}`);
  },
  getPracticeProblems: (params: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    const queryStr = qs.toString();
    return request<{
      items: PracticeProblem[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
      facets: {
        platforms: Array<{ slug: string; name: string; count: number }>;
        topics: string[];
        companies: string[];
        patterns: Array<{ slug: string; name: string }>;
        collections: Array<{ slug: string; title: string; type: string }>;
      };
    }>(`/practice/problems${queryStr ? `?${queryStr}` : ''}`);
  },
  updatePracticeProgress: (problem_id: string, status: PracticeStatus, notes?: string) =>
    request<{ problem_id: string; status: PracticeStatus; updated_at: string }>('/practice/progress', {
      method: 'POST',
      body: JSON.stringify({ problem_id, status, notes })
    }),
  getPracticeCatalogCoverage: () => request<CatalogCoverageReport>('/practice/catalog/coverage'),
  syncPracticeCatalog: (
    platform: 'all' | 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder' = 'all',
    mode: 'full' | 'incremental' = 'full'
  ) =>
    request<{ result: any; coverage: CatalogCoverageReport }>('/practice/catalog/sync', {
      method: 'POST',
      body: JSON.stringify({ platform, mode })
    })
};
