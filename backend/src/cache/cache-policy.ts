export type CacheDataClassification = 'public' | 'private_student' | 'institution_restricted' | 'non_cacheable';

export interface CachePolicyEntry {
  resource: string;
  classification: CacheDataClassification;
  ttlMs: number;
  maxStaleMs: number;
  browserCacheEligible: boolean;
  backendCacheEligible: boolean;
  edgeCacheEligible: boolean;
  requiresAuthzCheckBeforeServe: boolean;
  invalidationTriggers: string[];
}

export const CACHE_SCHEMA_VERSION = 'v2';

export const SENSITIVE_NON_CACHEABLE_FIELDS = [
  'password',
  'password_hash',
  'session_token',
  'better_auth_secret',
  'jwt_secret',
  'reset_token',
  'verification_token',
  'join_code',
  'api_key',
  'client_secret'
] as const;

const min = (m: number) => m * 60 * 1000;
const hr = (h: number) => h * 60 * 60 * 1000;

export const CACHE_POLICY_REGISTRY: Record<string, CachePolicyEntry> = {
  student_dashboard: {
    resource: 'student_dashboard',
    classification: 'private_student',
    ttlMs: Number(process.env.CACHE_TTL_STUDENT_DASHBOARD_MS || min(5)),
    maxStaleMs: min(30),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'goal_mutated', 'platform_mutated', 'profile_updated', 'logout']
  },
  coding_statistics: {
    resource: 'coding_statistics',
    classification: 'private_student',
    ttlMs: Number(process.env.CACHE_TTL_STATS_MS || min(15)),
    maxStaleMs: min(60),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'platform_mutated', 'logout']
  },
  activity_history: {
    resource: 'activity_history',
    classification: 'private_student',
    ttlMs: Number(process.env.CACHE_TTL_ACTIVITY_MS || min(15)),
    maxStaleMs: min(60),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'platform_mutated', 'logout']
  },
  personal_analytics: {
    resource: 'personal_analytics',
    classification: 'private_student',
    ttlMs: Number(process.env.CACHE_TTL_ANALYTICS_MS || min(15)),
    maxStaleMs: min(60),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'platform_mutated', 'logout']
  },
  global_leaderboard: {
    resource: 'global_leaderboard',
    classification: 'public',
    ttlMs: Number(process.env.CACHE_TTL_GLOBAL_LEADERBOARD_MS || min(15)),
    maxStaleMs: min(30),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: false,
    invalidationTriggers: ['sync_completed', 'privacy_updated', 'leaderboard_recalculated']
  },
  campus_leaderboard: {
    resource: 'campus_leaderboard',
    classification: 'institution_restricted',
    ttlMs: Number(process.env.CACHE_TTL_CAMPUS_LEADERBOARD_MS || min(10)),
    maxStaleMs: min(20),
    browserCacheEligible: false,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'membership_changed', 'role_changed']
  },
  professor_summary: {
    resource: 'professor_summary',
    classification: 'institution_restricted',
    ttlMs: Number(process.env.CACHE_TTL_PROFESSOR_SUMMARY_MS || min(5)),
    maxStaleMs: min(15),
    browserCacheEligible: false,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: true,
    invalidationTriggers: ['sync_completed', 'membership_changed', 'role_changed', 'batch_mutated']
  },
  public_profile: {
    resource: 'public_profile',
    classification: 'public',
    ttlMs: Number(process.env.CACHE_TTL_PUBLIC_PROFILE_MS || min(15)),
    maxStaleMs: min(30),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: false,
    requiresAuthzCheckBeforeServe: false,
    invalidationTriggers: ['privacy_updated', 'profile_updated', 'sync_completed']
  },
  platform_metadata: {
    resource: 'platform_metadata',
    classification: 'public',
    ttlMs: Number(process.env.CACHE_TTL_METADATA_MS || hr(24)),
    maxStaleMs: hr(48),
    browserCacheEligible: true,
    backendCacheEligible: true,
    edgeCacheEligible: true,
    requiresAuthzCheckBeforeServe: false,
    invalidationTriggers: ['catalog_sync']
  }
};

export function getCachePolicy(resource: keyof typeof CACHE_POLICY_REGISTRY | string): CachePolicyEntry {
  return (
    CACHE_POLICY_REGISTRY[resource] || {
      resource,
      classification: 'private_student',
      ttlMs: min(5),
      maxStaleMs: min(15),
      browserCacheEligible: false,
      backendCacheEligible: true,
      edgeCacheEligible: false,
      requiresAuthzCheckBeforeServe: true,
      invalidationTriggers: []
    }
  );
}
