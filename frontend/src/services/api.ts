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

function resolveApiBase(): string {
  const raw = (
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (!raw) return '/api';
  if (raw === '/api' || raw.endsWith('/api')) return raw;
  return `${raw}/api`;
}

const API_BASE = resolveApiBase();
const REQUEST_TIMEOUT_MS = 25000;
const TOKEN_KEY = 'codepulse_session_token';
const LEGACY_TOKEN_KEY = 'codepulse_token';

const inflightGets = new Map<string, Promise<unknown>>();
const shortGetCache = new Map<string, { expiresAt: number; data: unknown }>();
const SHORT_GET_CACHE_TTL_MS = 4000;
const MAX_CACHE_ENTRIES = 100;
let cacheEpoch = 0;

export function clearApiCache(): void {
  cacheEpoch++;
  inflightGets.clear();
  shortGetCache.clear();
  void clearAllBrowserCaches();
}

export function getAuthToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  clearApiCache();
  sessionStorage.setItem(TOKEN_KEY, token);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

export function removeAuthToken(): void {
  clearApiCache();
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
}

import { authClient } from '../lib/auth-client';
import { clearAllBrowserCaches } from '../utils/browserCache';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const token = getAuthToken();
  const cacheScope = token ? token.slice(-12) : 'cookie-or-anon';
  const cacheKey = `${cacheScope}:${endpoint}`;

  if (method !== 'GET') {
    clearApiCache();
  } else if (!options.signal) {
    const cached = shortGetCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existingInflight = inflightGets.get(cacheKey);
    if (existingInflight) {
      return existingInflight as Promise<T>;
    }
  }

  const requestEpoch = cacheEpoch;
  const execute = async (): Promise<T> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((options.headers as Record<string, string>) || {})
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', () => controller.abort(), { once: true });
      }
    }

    let res: Response;
    const isSafeGet = method === 'GET' || method === 'HEAD';
    let attempt = 0;
    while (true) {
      try {
        res = await fetch(`${API_BASE}${endpoint}`, {
          ...options,
          credentials: 'include',
          headers,
          signal: controller.signal
        });
        if (isSafeGet && (res.status === 502 || res.status === 503 || res.status === 504) && attempt < 1 && !options.signal) {
          attempt++;
          const retryAfterSec = Number(res.headers.get('Retry-After'));
          const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 3000)
            : Math.round(350 + Math.random() * 250);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        break;
      } catch (err: any) {
        if (isSafeGet && err?.name !== 'AbortError' && attempt < 1 && !options.signal) {
          attempt++;
          await new Promise((r) => setTimeout(r, Math.round(350 + Math.random() * 250)));
          continue;
        }
        clearTimeout(timeoutId);
        if (err?.name === 'AbortError') {
          throw new Error('Request timed out while waiting for the CodePulse backend. Please try again.');
        }
        throw new Error('Unable to reach the CodePulse backend server. Please verify the backend is running and accessible.');
      }
    }
    clearTimeout(timeoutId);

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
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          errMsg = 'CodePulse backend is temporarily unavailable. Please try again in a moment.';
        } else if (rawText.includes('Internal Server Error')) {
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

    const result = json !== null ? (json.data !== undefined ? json.data : json) : (rawText as unknown as T);
    if (method === 'GET' && !options.signal && requestEpoch === cacheEpoch) {
      if (shortGetCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = shortGetCache.keys().next().value;
        if (oldestKey) shortGetCache.delete(oldestKey);
      }
      shortGetCache.set(cacheKey, { expiresAt: Date.now() + SHORT_GET_CACHE_TTL_MS, data: result });
    }
    return result;
  };

  if (method === 'GET' && !options.signal) {
    const promise = execute().finally(() => {
      inflightGets.delete(cacheKey);
    });
    inflightGets.set(cacheKey, promise);
    return promise;
  }

  return execute();
}

export interface SyncEligibility {
  eligible: boolean;
  reason:
    | 'ELIGIBLE'
    | 'COOLDOWN_ACTIVE'
    | 'DAILY_QUOTA_EXHAUSTED'
    | 'SYNC_ALREADY_RUNNING'
    | 'NO_VERIFIED_PLATFORMS'
    | 'QUEUE_CAPACITY_REACHED'
    | 'ACCOUNT_RESTRICTED'
    | 'SERVICE_UNAVAILABLE';
  lastAcceptedSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  nextEligibleAt: string | null;
  remainingDailyQuota: number;
  dailyQuotaLimit: number;
  cooldownSeconds: number;
  activeJobId: string | null;
  connectedPlatforms: PlatformType[];
  retryAfterSeconds: number;
}

export interface SyncJobStatusResponse {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'partially_completed' | 'failed';
  requestType?: 'regular' | 'initial';
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  attempts: number;
  errorMessage: string | null;
  platforms: Record<string, string>;
  platformErrors?: Record<string, string | null>;
}

async function pollSyncJobToCompletion(
  jobId: string,
  onProgress?: (job: SyncJobStatusResponse) => void,
  signal?: AbortSignal
): Promise<SyncJobStatusResponse> {
  let delayMs = 1500;
  let lastSnapshot = '';
  const maxPolls = 45;
  for (let i = 0; i < maxPolls; i++) {
    if (signal?.aborted) {
      throw new Error('Sync polling cancelled');
    }
    await new Promise((r) => setTimeout(r, delayMs));
    if (typeof document !== 'undefined' && document.hidden) {
      delayMs = Math.min(8000, delayMs + 1500);
      continue;
    }
    const jobRes = await request<{ job?: SyncJobStatusResponse } & Partial<SyncJobStatusResponse>>(
      `/sync/${encodeURIComponent(jobId)}`,
      { signal }
    );
    const job = (jobRes.job || jobRes) as SyncJobStatusResponse;
    onProgress?.(job);
    if (job.status === 'completed' || job.status === 'partially_completed' || job.status === 'failed') {
      return job;
    }
    const snap = `${job.status}:${JSON.stringify(job.platforms || {})}`;
    if (snap === lastSnapshot) {
      delayMs = Math.min(6000, Math.round(delayMs * 1.5));
    } else {
      delayMs = 1500;
      lastSnapshot = snap;
    }
  }
  throw new Error('Sync job timed out while polling for completion.');
}


export interface OnboardingState {
  current_step: string;
  completed_steps: string[];
  skipped_institution: boolean;
  is_completed: boolean;
  completed_at?: string | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  category: string;
  title: string;
  message: string;
  link?: string | null;
  is_read: boolean;
  created_at: string;
  read_at?: string | null;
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
  linkPlatform: (platform: PlatformType, username: string) =>
    request<{ account: any; syncResult: any }>('/platforms/link', {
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

  getSyncEligibility: () => request<SyncEligibility>('/sync/eligibility'),
  getSyncJobStatus: (jobId: string) =>
    request<{ job?: SyncJobStatusResponse } & Partial<SyncJobStatusResponse>>(`/sync/${encodeURIComponent(jobId)}`).then(
      (res) => (res.job || res) as SyncJobStatusResponse
    ),
  syncAll: async (
    onProgress?: (job: SyncJobStatusResponse) => void,
    signal?: AbortSignal
  ): Promise<Record<PlatformType, { success: boolean; error?: string }>> => {
    const startRes = await request<{ jobId?: string; status?: string } & Record<string, any>>('/sync', {
      method: 'POST',
      signal
    });
    if (!startRes?.jobId) {
      return startRes as unknown as Record<PlatformType, { success: boolean; error?: string }>;
    }
    const job = await pollSyncJobToCompletion(startRes.jobId, onProgress, signal);
    const out: Record<string, { success: boolean; error?: string }> = {};
    for (const [plat, st] of Object.entries(job.platforms || {})) {
      out[plat] = {
        success: st === 'completed',
        error: job.platformErrors?.[plat] || undefined
      };
    }
    return out as Record<PlatformType, { success: boolean; error?: string }>;
  },
  syncPlatform: async (
    platform: PlatformType,
    onProgress?: (job: SyncJobStatusResponse) => void,
    signal?: AbortSignal
  ) => {
    const res = await request<{ success: boolean; jobId?: string; data?: any }>(`/sync/${platform}`, {
      method: 'POST',
      signal
    });
    if (res?.jobId) {
      const job = await pollSyncJobToCompletion(res.jobId, onProgress, signal);
      return { success: job.status === 'completed', data: job };
    }
    return res;
  },

  // Stats & Visualizations
  getDashboardSummary: (period = '30d', platform = 'all') =>
    request<any>(`/dashboard/summary?period=${encodeURIComponent(period)}&platform=${encodeURIComponent(platform)}`),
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
    }),

  // Student Assignments
  getStudentAssignments: () => request<any[]>('/assignments'),
  verifyStudentAssignment: (id: string) =>
    request<any>(`/assignments/${encodeURIComponent(id)}/verify`, { method: 'POST' }),

  // Professor Module
  professor: {
    getOverview: (institutionId?: string) =>
      request<any>(`/professor/overview${institutionId ? `?institution_id=${encodeURIComponent(institutionId)}` : ''}`),
    listStudents: (params: Record<string, any> = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/professor/students?${qs.toString()}`);
    },
    getStudentDetail: (studentId: string) =>
      request<any>(`/professor/students/${encodeURIComponent(studentId)}`),
    listBatches: (params: Record<string, any> = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any[]>(`/professor/batches?${qs.toString()}`);
    },
    createBatch: (data: { name: string; department: string; academic_year: string; section?: string; description?: string }) =>
      request<any>('/professor/batches', { method: 'POST', body: JSON.stringify(data) }),
    updateBatch: (batchId: string, data: Record<string, any>) =>
      request<any>(`/professor/batches/${encodeURIComponent(batchId)}`, { method: 'PATCH', body: JSON.stringify(data) }),
    deleteBatch: (batchId: string, hard = false) =>
      request<any>(`/professor/batches/${encodeURIComponent(batchId)}${hard ? '?hard=true' : ''}`, { method: 'DELETE' }),
    getBatchDetail: (batchId: string) =>
      request<any>(`/professor/batches/${encodeURIComponent(batchId)}`),
    addStudentsToBatch: (batchId: string, studentIds: string[]) =>
      request<any>(`/professor/batches/${encodeURIComponent(batchId)}/students`, {
        method: 'POST',
        body: JSON.stringify({ student_ids: studentIds })
      }),
    removeStudentFromBatch: (batchId: string, studentId: string) =>
      request<any>(`/professor/batches/${encodeURIComponent(batchId)}/students/${encodeURIComponent(studentId)}`, {
        method: 'DELETE'
      }),
    searchProblems: (params: { platform?: string; difficulty?: string; topic?: string; search?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any[]>(`/professor/problems/search?${qs.toString()}`);
    },
    syncCatalog: (platform: 'all' | 'leetcode' | 'codechef' | 'codeforces' | 'geeksforgeeks' = 'all') =>
      request<any>('/practice/catalog/sync', { method: 'POST', body: JSON.stringify({ platform }) }),
    listAssignments: (params: { status?: string; search?: string } = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any[]>(`/professor/assignments?${qs.toString()}`);
    },
    createAssignment: (data: any) =>
      request<any>('/professor/assignments', { method: 'POST', body: JSON.stringify(data) }),
    getAssignmentDetail: (id: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}`),
    updateAssignment: (id: string, data: any) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) }),
    publishAssignment: (id: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}/publish`, { method: 'POST' }),
    extendAssignment: (id: string, dueDate: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}/extend`, {
        method: 'POST',
        body: JSON.stringify({ due_date: dueDate })
      }),
    cancelAssignment: (id: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    syncAssignmentProgress: (id: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(id)}/sync-progress`, { method: 'POST' }),
    getAnalytics: (params: { period?: string; start_date?: string; end_date?: string; batch_id?: string; student_id?: string } = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/professor/analytics?${qs.toString()}`);
    },
    getLeaderboard: (params: { scope?: string; department?: string; batch_id?: string; assignment_id?: string; limit?: number } = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/professor/leaderboard?${qs.toString()}`);
    },
    getReport: (params: { type: string; student_id?: string; batch_id?: string; assignment_id?: string; format?: 'json' | 'csv' }) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/professor/reports?${qs.toString()}`);
    },
    getSettings: () => request<any>('/professor/settings'),
    updateSettings: (data: Record<string, any>) =>
      request<any>('/professor/settings', { method: 'PATCH', body: JSON.stringify(data) }),
    lookupUserByEmail: (email: string) =>
      request<any>(`/professor/users/lookup?email=${encodeURIComponent(email)}`),
    addExistingStudent: (data: { email: string; register_number: string; department: string; academic_year: string; section?: string; batch_id?: string }) =>
      request<any>('/professor/students/add-existing', { method: 'POST', body: JSON.stringify(data) }),
    inviteStudent: (data: { email: string; register_number?: string; department?: string; academic_year?: string; section?: string; batch_id?: string }) =>
      request<any>('/professor/students/invite', { method: 'POST', body: JSON.stringify(data) }),
    listInvites: () => request<any[]>('/professor/invites'),
    transferStudent: (studentId: string, data: { department?: string; academic_year?: string; section?: string; to_batch_id?: string; reason?: string }) =>
      request<any>(`/professor/students/${encodeURIComponent(studentId)}/transfer`, { method: 'POST', body: JSON.stringify(data) }),
    listJoinRequests: (status = 'pending') =>
      request<any[]>(`/professor/join-requests?status=${encodeURIComponent(status)}`),
    reviewJoinRequest: (requestId: string, decision: 'approved' | 'rejected', reason?: string) =>
      request<any>(`/professor/join-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason })
      }),
    previewCsv: (rows: any[]) =>
      request<any>('/professor/csv/preview', { method: 'POST', body: JSON.stringify({ rows }) }),
    confirmCsv: (filename: string, rows: any[]) =>
      request<any>('/professor/csv/confirm', { method: 'POST', body: JSON.stringify({ filename, rows }) }),
    listImportJobs: () => request<any[]>('/professor/csv/jobs')
  },

  // Self-Service Enrollment
  enrollment: {
    getStatus: () => request<any>('/enrollment/status'),
    validateCode: (joinCode: string) =>
      request<any>('/enrollment/validate-code', { method: 'POST', body: JSON.stringify({ join_code: joinCode }) }),
    requestEnrollment: (data: { join_method: 'join_code' | 'verified_email'; join_code?: string; institution_id?: string; register_number: string; department: string; academic_year: string; section?: string }) =>
      request<any>('/enrollment/request', { method: 'POST', body: JSON.stringify(data) }),
    cancelRequest: (requestId: string) =>
      request<any>(`/enrollment/requests/${encodeURIComponent(requestId)}/cancel`, { method: 'POST' }),
    leaveInstitution: () => request<any>('/enrollment/leave', { method: 'POST' }),
    acceptInvite: (token: string) =>
      request<any>('/enrollment/accept-invite', { method: 'POST', body: JSON.stringify({ token }) })
  },

  // Campus Workspace (Enrolled Students Only)
  campus: {
    getOverview: () => request<any>('/campus/overview'),
    getLeaderboard: (params: { scope?: string; department?: string; batch_id?: string } = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/campus/leaderboard?${qs.toString()}`);
    }
  },

  // Super Admin Module
  admin: {
    listInstitutions: () => request<any[]>('/admin/institutions'),
    createInstitution: (data: { name: string; code: string; domain?: string; city?: string; state?: string; country?: string }) =>
      request<any>('/admin/institutions', { method: 'POST', body: JSON.stringify(data) }),
    getInstitutionDetail: (id: string) => request<any>(`/admin/institutions/${encodeURIComponent(id)}`),
    updateInstitution: (id: string, data: Record<string, any>) =>
      request<any>(`/admin/institutions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) }),
    generateJoinCode: (id: string, expiresInDays?: number) =>
      request<any>(`/admin/institutions/${encodeURIComponent(id)}/join-code`, {
        method: 'POST',
        body: JSON.stringify({ expires_in_days: expiresInDays })
      }),
    assignProfessor: (institutionId: string, data: { user_id?: string; email?: string; employee_id?: string; department?: string; designation?: string }) =>
      request<any>(`/admin/institutions/${encodeURIComponent(institutionId)}/professors`, {
        method: 'POST',
        body: JSON.stringify(data)
      }),
    revokeProfessor: (institutionId: string, userId: string) =>
      request<any>(`/admin/institutions/${encodeURIComponent(institutionId)}/professors/${encodeURIComponent(userId)}`, {
        method: 'DELETE'
      }),
    assignStudent: (institutionId: string, data: { user_id?: string; email?: string; register_number?: string; department?: string; academic_year?: string; section?: string }) =>
      request<any>(`/admin/institutions/${encodeURIComponent(institutionId)}/students`, {
        method: 'POST',
        body: JSON.stringify(data)
      }),
    searchUsers: (q: string) => request<any[]>(`/admin/users/search?q=${encodeURIComponent(q)}`),
    listUsers: (params: { role?: string; search?: string; page?: number; limit?: number } = {}) => {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      return request<any>(`/admin/users?${qs.toString()}`);
    },
    getAuditLogs: (institutionId?: string) =>
      request<any[]>(`/admin/audit-logs${institutionId ? `?institution_id=${encodeURIComponent(institutionId)}` : ''}`),
    listJoinRequests: (institutionId?: string, status = 'pending') => {
      const qs = new URLSearchParams({ status });
      if (institutionId) qs.set('institution_id', institutionId);
      return request<any[]>(`/admin/join-requests?${qs.toString()}`);
    },
    reviewJoinRequest: (institutionId: string, requestId: string, decision: 'approved' | 'rejected', reason?: string) =>
      request<any>(`/admin/institutions/${encodeURIComponent(institutionId)}/join-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason })
      }),
    transferStudent: (studentId: string, data: { from_institution_id: string; to_institution_id?: string; department?: string; academic_year?: string; section?: string; to_batch_id?: string; reason?: string }) =>
      request<any>(`/admin/students/${encodeURIComponent(studentId)}/transfer`, { method: 'POST', body: JSON.stringify(data) }),
    getSystemHealth: () => request<any>('/admin/system-health'),
    triggerCatalogSync: (platform: string = 'all') =>
      request<any>('/admin/catalog/sync', { method: 'POST', body: JSON.stringify({ platform }) })
  },

  // Phase 5: Direct Enrollment (D-04), Onboarding, Courses & Notifications
  joinInstitutionDirect: (data: {
    join_code: string;
    register_number?: string;
    department?: string;
    academic_year?: string;
    section?: string;
  }) =>
    request<{ enrolled: boolean; membership: any; institution: { id: string; name: string; code: string } }>(
      '/enrollment/join',
      { method: 'POST', body: JSON.stringify(data) }
    ),
  getOnboarding: () => request<OnboardingState>('/student/onboarding'),
  updateOnboarding: (data: Partial<OnboardingState>) =>
    request<OnboardingState>('/student/onboarding', { method: 'PATCH', body: JSON.stringify(data) }),
  getStudentCourses: () =>
    request<{ enrolled: boolean; courses: any[]; phase6Pending?: boolean; message?: string }>('/student/courses'),
  getNotifications: () =>
    request<{ items: NotificationItem[]; unreadCount: number }>('/notifications'),
  markNotificationRead: (id: string) =>
    request<{ read: boolean }>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ readAll: boolean }>('/notifications/read-all', { method: 'POST' }),

  // Phase 6: Institution, Departments, Courses, Evaluations & Announcements
  phase6: {
    getProfessorDashboardSummary: () => request<any>('/professor/dashboard/summary'),
    listDepartments: () => request<any[]>('/professor/departments'),
    createDepartment: (data: { code: string; name: string }) =>
      request<any>('/professor/departments', { method: 'POST', body: JSON.stringify(data) }),
    rotateJoinCode: (data: { max_uses?: number; expires_in_days?: number } = {}) =>
      request<any>('/professor/enrollment/codes', { method: 'POST', body: JSON.stringify(data) }),
    revokeJoinCode: () =>
      request<any>('/professor/enrollment/codes/revoke', { method: 'POST' }),
    listCourses: () => request<any[]>('/professor/courses'),
    createCourse: (data: { title: string; description?: string; audience_type?: string }) =>
      request<any>('/professor/courses', { method: 'POST', body: JSON.stringify(data) }),
    publishCourse: (courseId: string) =>
      request<any>(`/professor/courses/${encodeURIComponent(courseId)}/publish`, { method: 'POST' }),
    archiveCourse: (courseId: string) =>
      request<any>(`/professor/courses/${encodeURIComponent(courseId)}/archive`, { method: 'POST' }),
    listEvaluations: (status?: string) =>
      request<any[]>(`/professor/evaluations${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    evaluateAssignment: (assignmentId: string) =>
      request<any>(`/professor/assignments/${encodeURIComponent(assignmentId)}/evaluate`, { method: 'POST' }),
    recordManualEvaluation: (data: {
      assignment_id: string;
      assignment_problem_id: string;
      student_id: string;
      status: 'MANUALLY_VERIFIED' | 'REJECTED' | 'MANUAL_REVIEW_REQUIRED';
      marks_awarded: number;
      feedback?: string;
      reason?: string;
    }) =>
      request<any>('/professor/evaluations/manual', { method: 'POST', body: JSON.stringify(data) }),
    listAnnouncements: () => request<any[]>('/professor/announcements'),
    createAnnouncement: (data: { title: string; body: string; audience_type?: string }) =>
      request<any>('/professor/announcements', { method: 'POST', body: JSON.stringify(data) }),
    publishAnnouncement: (id: string) =>
      request<any>(`/professor/announcements/${encodeURIComponent(id)}/publish`, { method: 'POST' }),
    getStudentCoursesV6: () =>
      request<{ enrolled: boolean; courses: any[] }>('/student/courses/v6'),
    getStudentCourseDetail: (courseId: string) =>
      request<any>(`/student/courses/${encodeURIComponent(courseId)}`),
    getStudentAssignmentsDetailed: () =>
      request<any[]>('/student/assignments/detailed')
  },

  // Phase 7: Super Admin Portal
  phase7: {
    getDashboardSummary: () => request<any>('/admin/dashboard/summary'),
    updateInstitutionLifecycle: (id: string, status: 'active' | 'suspended' | 'archived', reason: string) =>
      request<any>(`/admin/institutions/${encodeURIComponent(id)}/lifecycle`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason })
      }),
    suspendUser: (id: string, reason: string) =>
      request<any>(`/admin/users/${encodeURIComponent(id)}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    restoreUser: (id: string, reason: string) =>
      request<any>(`/admin/users/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    revokeUserSessions: (id: string, reason: string) =>
      request<any>(`/admin/users/${encodeURIComponent(id)}/revoke-sessions`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    listSyncJobs: (status?: string) =>
      request<any>(`/admin/sync/jobs${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    recoverSyncJob: (jobId: string, reason: string) =>
      request<any>(`/admin/sync/jobs/${encodeURIComponent(jobId)}/recover`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    getIntegrationsStatus: () => request<any[]>('/admin/integrations/status'),
    getInfrastructureServers: () => request<any>('/admin/infrastructure/servers'),
    controlRotation: (action: 'rotate' | 'pause' | 'resume', reason: string) =>
      request<any>(`/admin/infrastructure/rotation/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      }),
    listSecurityEvents: () => request<any[]>('/admin/security-events'),
    searchAuditLogs: () => request<any[]>('/admin/audit-logs/search'),
    getConfiguration: () => request<any>('/admin/configuration'),
    updateConfiguration: (config_key: string, config_value: unknown) =>
      request<any>('/admin/configuration', {
        method: 'PATCH',
        body: JSON.stringify({ config_key, config_value })
      })
  },
  mfa: {
    getStatus: () =>
      request<{
        isSuperAdmin: boolean;
        mfaRequired: boolean;
        mfaEnrolled: boolean;
        mfaVerified: boolean;
        reauthenticated: boolean;
        reauthExpiresInSeconds: number;
        adminReauthTtlSeconds: number;
      }>('/admin/mfa/status'),
    startEnroll: (password: string) =>
      request<{ totpURI: string; backupCodes: string[] }>('/admin/mfa/enroll/start', {
        method: 'POST',
        body: JSON.stringify({ password })
      }),
    verifyEnroll: (code: string) =>
      request<{ mfaEnrolled: boolean; mfaVerified: boolean }>('/admin/mfa/enroll/verify', {
        method: 'POST',
        body: JSON.stringify({ code })
      }),
    verifyChallenge: (code: string, isBackupCode = false) =>
      request<{ mfaVerified: boolean; reauthenticated: boolean }>('/admin/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code, isBackupCode })
      }),
    reauth: (code: string, isBackupCode = false) =>
      request<{ reauthenticated: boolean; reauthExpiresInSeconds: number }>('/admin/mfa/reauth', {
        method: 'POST',
        body: JSON.stringify({ code, isBackupCode })
      }),
    regenerateBackupCodes: (password: string) =>
      request<{ backupCodes: string[] }>('/admin/mfa/backup-codes/regenerate', {
        method: 'POST',
        body: JSON.stringify({ password })
      })
  }
};
