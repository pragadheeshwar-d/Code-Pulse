export type PlatformType = 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder' | 'github';

export const ALL_SUPPORTED_PLATFORMS: readonly PlatformType[] = [
  'leetcode',
  'codechef',
  'codeforces',
  'geeksforgeeks',
  'atcoder',
  'github'
] as const;

export type CollectorOutcome =
  | 'SUCCESS'
  | 'PARTIAL_SUCCESS'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_RESTRICTED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UNSUPPORTED_METRIC'
  | 'INVALID_RESPONSE'
  | 'PERMANENT_FAILURE';

export interface User {
  id: string;
  name: string;
  email?: string;
  headline?: string;
  created_at: string;
  updated_at: string;
}

export interface PlatformAccount {
  id: string;
  user_id: string;
  platform: PlatformType;
  username: string;
  profile_url: string;
  connection_status: 'connected' | 'error' | 'disconnected';
  is_verified?: number;
  verified_at?: string | null;
  last_synced_at: string | null;
  last_error?: string | null;
  highest_rating?: number | null;
  current_rank?: string | null;
  max_rank?: string | null;
  rating_color?: string | null;
  contest_count?: number;
  accepted_submissions?: number;
  sync_cursor?: string | null;
  last_attempted_sync_at?: string | null;
  sync_status?: string;
  data_completeness?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NormalizedProblem {
  platform: PlatformType;
  external_id: string;
  title: string;
  slug?: string;
  url?: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Other';
  topic?: string;
  solved_at: string;
}

export interface NormalizedContest {
  platform: PlatformType;
  external_contest_id: string;
  name: string;
  contest_date: string;
  url?: string;
  rank?: number;
  problems_solved?: number;
  rating_before?: number;
  rating_after?: number;
  rating_change?: number;
  performance?: number;
}

export interface NormalizedActivity {
  platform: PlatformType;
  activity_date: string; // YYYY-MM-DD
  problems_solved: number;
  submissions: number;
  rating_change?: number;
  metadata?: Record<string, any>;
}

export interface NormalizedProfileData {
  platform: PlatformType;
  username: string;
  profile_url: string;
  total_solved: number;
  easy_solved: number;
  medium_solved: number;
  hard_solved: number;
  rating: number | null;
  highest_rating?: number | null;
  rank: number | null;
  current_rank?: string | null;
  max_rank?: string | null;
  rating_color?: string | null;
  contest_count?: number;
  accepted_submissions?: number;
  accuracy?: number | null;
  verdict_distribution?: Record<string, number>;
  language_distribution?: Record<string, number>;
  sync_cursor?: string | null;
  data_completeness?: Record<string, any>;
  current_streak: number;
  longest_streak: number;
  total_submissions: number;
  active_days: number;
  topics?: Record<string, number>; // topic name -> solved count
  recent_problems: NormalizedProblem[];
  contests: NormalizedContest[];
  activities: NormalizedActivity[];
  raw_metadata?: Record<string, any>;
}

export interface StatSnapshot {
  id: string;
  platform_account_id: string;
  user_id: string;
  platform: PlatformType;
  total_solved: number;
  easy_solved: number;
  medium_solved: number;
  hard_solved: number;
  rating: number | null;
  highest_rating?: number | null;
  rank: number | null;
  accepted_submissions?: number;
  contest_count?: number;
  accuracy?: number | null;
  verdict_distribution?: string | null;
  language_distribution?: string | null;
  current_streak: number;
  longest_streak: number;
  total_submissions: number;
  active_days: number;
  recorded_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  goal_type: 'problems_solved' | 'active_days' | 'contest_rating' | 'contest_count' | 'platform_solved';
  target: number;
  platform?: PlatformType | null;
  start_date: string;
  end_date: string;
  status: 'active' | 'completed' | 'expired';
  current?: number;
  progress_percentage?: number;
  created_at: string;
  updated_at: string;
}

export interface SyncLog {
  id: string;
  user_id: string;
  platform: PlatformType;
  status: 'success' | 'failed' | 'in_progress';
  started_at: string;
  completed_at: string | null;
  records_processed: number;
  error_message: string | null;
}
