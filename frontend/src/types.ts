export type PlatformType = 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder';
export type UserRole = 'super_admin' | 'professor' | 'student';

export interface InstitutionInfo {
  id: string;
  name: string;
  code: string;
  role?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  username?: string | null;
  email?: string;
  headline?: string;
  image?: string | null;
  role?: UserRole;
  register_number?: string | null;
  department?: string | null;
  academic_year?: string | null;
  section?: string | null;
  institution?: InstitutionInfo | null;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  id: string;
  user_id: string;
  auto_sync_interval: 'manual' | '6h' | '12h' | '24h';
  theme: string;
  notifications_enabled: number;
  is_public?: number | boolean;
}

export interface PlatformCardData {
  id?: string;
  platform: PlatformType;
  connected: boolean;
  is_verified?: boolean;
  verified_at?: string | null;
  username: string | null;
  profile_url: string | null;
  last_synced_at: string | null;
  last_attempted_sync_at?: string | null;
  sync_status?: string;
  connection_status: 'connected' | 'error' | 'not_connected';
  last_error?: string | null;
  highest_rating?: number | null;
  current_rank?: string | null;
  max_rank?: string | null;
  rating_color?: string | null;
  contest_count?: number;
  accepted_submissions?: number;
  data_completeness?: Record<string, any> | null;
  stats: {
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
    current_streak: number;
    longest_streak: number;
    total_submissions: number;
    active_days: number;
    recorded_at: string;
  } | null;
}

export interface VerificationChallengeData {
  challenge_id: string;
  platform: PlatformType;
  username: string;
  token: string;
  expected_field: string;
  instructions: string;
  profile_url: string;
  expires_at: string;
  attempts_remaining: number;
}

export interface VerificationStatusData {
  has_active_challenge: boolean;
  is_verified: boolean;
  platform: PlatformType;
  username?: string;
  token_preview?: string;
  expected_field?: string;
  instructions?: string;
  profile_url?: string;
  expires_at?: string;
  attempts?: number;
  max_attempts?: number;
  attempts_remaining?: number;
}

export interface DashboardOverview {
  has_data: boolean;
  total_problems: number | null;
  active_days: number | null;
  current_streak: number | null;
  longest_streak: number | null;
  total_submissions: number | null;
  last_synced_at: string | null;
}

export interface ChartPoint {
  date: string;
  daily: number;
  cumulative: number;
}

export interface HeatmapDay {
  date: string;
  count: number;
  problems_solved: number;
  submissions: number;
  platforms: string[];
  level: number; // 0, 1, 2, 3, 4
}

export interface DifficultyData {
  easy: { count: number; percentage: number };
  medium: { count: number; percentage: number };
  hard: { count: number; percentage: number };
  total: number;
}

export interface TopicData {
  name: string;
  count: number;
  percentage: number;
}

export interface RecentProblem {
  id?: string;
  platform: PlatformType;
  external_problem_id?: string;
  slug?: string;
  atcoder_category?: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Other';
  topic?: string;
  date: string;
  url?: string;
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
  status: 'active' | 'completed' | 'expired' | 'failed';
  current?: number;
  progress_percentage?: number;
  created_at: string;
  updated_at: string;
}

export interface ContestRecord {
  id?: string;
  platform: PlatformType;
  external_contest_id?: string;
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

export interface SyncLog {
  id: string;
  platform: PlatformType;
  status: 'success' | 'completed' | 'failed' | 'in_progress';
  started_at: string;
  completed_at: string | null;
  records_processed: number;
  error_message: string | null;
}

export type LeaderboardCategory =
  | 'global'
  | 'monthly'
  | 'streaks'
  | 'problems'
  | 'contests'
  | 'improved'
  | 'friends';

export type LeaderboardPeriod = 'all' | 'monthly' | 'weekly';

export interface LeaderboardPlatformStat {
  platform: PlatformType;
  username: string;
  is_verified: boolean;
  total_solved: number;
  rating: number | null;
  current_streak: number;
}

export interface LeaderboardEntry {
  rank: number;
  previous_rank: number | null;
  rank_change: number | null;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  country: string | null;
  college: string | null;
  is_verified: boolean;
  is_current_user: boolean;
  is_following: boolean;
  overall_score: number;
  problem_solving_score: number;
  contest_score: number;
  consistency_score: number;
  difficulty_score: number;
  improvement_score: number;
  verified_problems_count: number;
  monthly_problems_count: number;
  weekly_problems_count: number;
  current_streak: number;
  longest_streak: number;
  scoring_version: string;
  calculated_at: string;
  platforms: LeaderboardPlatformStat[];
}

export interface LeaderboardOverview {
  total_ranked_developers: number;
  total_verified_problems: number;
  current_user_rank: number | null;
  current_user_previous_rank: number | null;
  last_calculated_at: string | null;
  filters: {
    countries: string[];
    colleges: string[];
    platforms: PlatformType[];
  };
}

export interface LeaderboardRankingsResponse {
  items: LeaderboardEntry[];
  podium: LeaderboardEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface LeaderboardMyRanking {
  ranked: boolean;
  unranked_reason: string | null;
  next_step: string | null;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  country: string | null;
  college: string | null;
  visibility: 'public' | 'private';
  show_in_global: boolean;
  show_in_college: boolean;
  global_rank: number | null;
  country_rank: number | null;
  college_rank: number | null;
  previous_rank: number | null;
  rank_change: number | null;
  overall_score: number;
  problem_solving_score: number;
  contest_score: number;
  consistency_score: number;
  difficulty_score: number;
  improvement_score: number;
  verified_problems_count: number;
  current_streak: number;
  longest_streak: number;
  scoring_version: string;
  platforms: LeaderboardPlatformStat[];
}

export interface LeaderboardDeveloperDetail {
  user_id: string;
  username: string;
  display_name: string;
  headline: string | null;
  avatar_url: string | null;
  country: string | null;
  college: string | null;
  global_rank: number | null;
  country_rank: number | null;
  college_rank: number | null;
  previous_rank: number | null;
  rank_change: number | null;
  is_following: boolean;
  is_current_user: boolean;
  overall_score: number;
  problem_solving_score: number;
  contest_score: number;
  consistency_score: number;
  difficulty_score: number;
  improvement_score: number;
  verified_problems_count: number;
  current_streak: number;
  longest_streak: number;
  scoring_version: string;
  calculated_at: string | null;
  platforms: LeaderboardPlatformStat[];
}

export interface LeaderboardHistoryResponse {
  username: string;
  range: '7d' | '30d' | '90d' | 'all';
  current_rank: number | null;
  previous_rank: number | null;
  highest_rank: number | null;
  history: Array<{
    date: string;
    rank: number;
    previous_rank: number | null;
    score: number;
    verified_problems_count: number;
    created_at: string;
  }>;
}

export interface EducationEntry {
  id: string;
  user_id?: string;
  education_level: string;
  degree: string;
  field_of_study: string;
  institution: string;
  graduation_year: string;
}

export type SocialLinkPlatform =
  | 'github'
  | 'linkedin'
  | 'twitter'
  | 'youtube'
  | 'portfolio'
  | 'website'
  | 'custom';

export interface SocialLinkEntry {
  id: string;
  user_id?: string;
  platform: SocialLinkPlatform;
  label?: string | null;
  url: string;
  display_order?: number;
}

export interface NotificationPreferences {
  email_daily_reminder: boolean;
  email_weekly_report: boolean;
  email_streak_milestone: boolean;
  email_leaderboard_update: boolean;
  email_platform_sync: boolean;
  email_product_announcements: boolean;
  inapp_daily_reminder: boolean;
  inapp_weekly_report: boolean;
  inapp_streak_milestone: boolean;
  inapp_leaderboard_update: boolean;
  inapp_platform_sync: boolean;
  inapp_product_announcements: boolean;
}

export interface SessionRecord {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  is_current: number;
}

export interface SecurityInfoResponse {
  has_password: boolean;
  two_factor_supported: boolean;
  active_sessions: SessionRecord[];
  login_history: SessionRecord[];
}

export interface FullSettingsData {
  personal: {
    id: string;
    name: string;
    username: string | null;
    bio: string;
    location: string;
    website: string;
    dob: string;
    show_dob: boolean;
    image: string | null;
    email: string;
    email_verified: boolean;
    created_at: string;
  };
  professional: {
    profession: string;
    organization: string;
    industry: string;
    interests: string[];
  };
  education: EducationEntry[];
  social_links: SocialLinkEntry[];
  account: {
    id: string;
    email: string;
    email_verified: boolean;
    created_at: string;
    pending_email_change: {
      id: string;
      new_email: string;
      expires_at: string;
      created_at: string;
    } | null;
  };
  visibility: {
    is_public: boolean;
    leaderboard_visibility: 'public' | 'private';
    show_in_global: boolean;
    show_in_college: boolean;
    show_coding_stats: boolean;
    show_activity_history: boolean;
    show_social_links: boolean;
    show_professional_info: boolean;
    show_education: boolean;
    country: string;
    college: string;
  };
  notifications: NotificationPreferences;
}
