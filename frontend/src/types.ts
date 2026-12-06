export type PlatformType = 'leetcode' | 'codechef' | 'geeksforgeeks' | 'codeforces' | 'atcoder';

export interface UserProfile {
  id: string;
  name: string;
  email?: string;
  headline?: string;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  id: string;
  user_id: string;
  auto_sync_interval: 'manual' | '6h' | '12h' | '24h';
  theme: string;
  notifications_enabled: number;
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

export type PracticePlatformSlug =
  | 'leetcode'
  | 'codechef'
  | 'codeforces'
  | 'geeksforgeeks'
  | 'atcoder'
  | 'hackerrank'
  | 'hackerearth';

export type PracticeStatus = 'unsolved' | 'attempted' | 'solved' | 'revision';

export interface PracticeProblem {
  id: string;
  canonical_key: string;
  platform: PracticePlatformSlug;
  external_problem_id: string;
  title: string;
  slug: string;
  url: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: string;
  pattern_slug: string;
  company_tags: string[];
  source_attribution: string;
  status: PracticeStatus;
  progress_source: 'synced' | 'manual' | 'none';
  solved_at?: string | null;
  last_practiced_at?: string | null;
  company_classification?: 'verified' | 'frequently_reported' | 'recommended' | 'general_dsa';
  company_confidence?: string;
  company_source?: string;
  section_name?: string | null;
  step_number?: number | null;
}

export interface PracticeRecommendation {
  problem: PracticeProblem;
  category:
    | 'Smart Next Problem'
    | 'Continue Learning'
    | 'Improve Weak Topics'
    | 'Never Attempted'
    | 'Revision'
    | 'Difficulty Progression'
    | 'Daily Challenge';
  reason: string;
  score: number;
}

export interface PracticeRecommendationsResponse {
  historyStatus: 'verified' | 'partial' | 'unavailable';
  historySummary: {
    connectedPlatforms: string[];
    verifiedSolvedProblemsCount: number;
    totalSnapshotSolved: number;
    difficulty: { easy: number; medium: number; hard: number; total: number };
    weakPatterns: Array<{ slug: string; name: string; count: number }>;
    strongestPatterns: Array<{ slug: string; name: string; count: number }>;
  };
  recommendations: PracticeRecommendation[];
}

export interface PracticePattern {
  id: string;
  slug: string;
  name: string;
  category: string;
  explanation: string;
  when_to_use: string;
  recognition_signals: string[];
  display_order: number;
  solvedCount: number;
  totalCount: number;
  beginnerCount: number;
  intermediateCount: number;
  advancedCount: number;
  completionPercentage: number;
}

export interface PracticePatternsResponse {
  summary: {
    totalIndexedUniqueProblems: number;
    totalVerifiedSolved: number;
    totalUnsolved: number;
    totalPatterns: number;
  };
  patterns: PracticePattern[];
}

export interface PracticeCollection {
  id: string;
  slug: string;
  title: string;
  collection_type: 'problem_set' | 'interview';
  category: string;
  description: string;
  duration_days: number | null;
  source_name: string;
  source_url: string;
  coverage_note: string;
  solvedCount: number;
  totalCount: number;
  unsolvedCount?: number;
  completionPercentage: number;
  verifiedSourceCount?: number | null;
  missingCount?: number | null;
  coverageStatus?: 'complete' | 'partial' | 'syncing' | 'failed' | 'unverified';
  coverageReason?: string;
  lastSyncedAt?: string | null;
  difficultyBreakdown?: { easy: number; medium: number; hard: number };
  classificationBreakdown?: {
    verified: number;
    frequently_reported: number;
    recommended: number;
    general_dsa: number;
  };
  problems: PracticeProblem[];
}

export interface PracticeDashboardSummary {
  historyStatus: 'verified' | 'partial' | 'unavailable';
  smartRecommendation: PracticeRecommendation | null;
  patternsSummary: {
    totalPatterns: number;
    popularPatterns: Array<{
      slug: string;
      name: string;
      solvedCount: number;
      totalCount: number;
      completionPercentage: number;
    }>;
    overallCompletionPercentage: number;
  };
  interviewSummary: {
    totalCollections: number;
    featuredCompanies: string[];
  };
  problemSetsSummary: {
    totalSets: number;
    plans: string[];
  };
  allProblemsSummary: {
    totalProblems: number;
    platformCount: number;
  };
}

export interface CatalogPlatformCoverage {
  platform: PracticePlatformSlug;
  indexedCount: number;
  totalReportedByPlatform: number | null;
  status: 'idle' | 'syncing' | 'completed' | 'partial' | 'failed';
  pagesProcessed: number;
  failedPages: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  limitationNote: string | null;
}

export interface CatalogCoverageReport {
  totalUniqueProblems: number;
  problemsWithoutPatternMappings?: number;
  duplicateRecords?: number;
  platforms: CatalogPlatformCoverage[];
  topicCounts: Array<{ topic: string; count: number }>;
  recentLogs: Array<{
    id: string;
    platform: string;
    sync_mode: string;
    status: string;
    problems_upserted: number;
    new_problems_added: number;
    pages_processed: number;
    failed_pages: number;
    started_at: string;
    completed_at: string | null;
    error_message: string | null;
  }>;
}
