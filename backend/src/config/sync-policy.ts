export interface SyncPolicyConfig {
  enableAutoSync: boolean;
  cooldownHours: number;
  cooldownMs: number;
  maxUserSyncsPerDay: number;
  quotaWindowHours: number;
  maxConcurrentSyncJobs: number;
  maxConcurrentPlatformsPerJob: number;
  maxPendingSyncJobs: number;
  platformMaxAttempts: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  platformTimeoutMs: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string, min = 1, max = 100000): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`[SyncPolicy] Invalid ${name}="${raw}". Must be an integer between ${min} and ${max}.`);
  }
  return n;
}

function parsePositiveFloat(raw: string | undefined, fallback: number, name: string, min = 0.001, max = 168): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`[SyncPolicy] Invalid ${name}="${raw}". Must be a number between ${min} and ${max}.`);
  }
  return n;
}

export function getSyncPolicyConfig(): SyncPolicyConfig {
  const autoRaw = process.env.ENABLE_AUTO_SYNC;
  if (autoRaw !== undefined && autoRaw !== 'true' && autoRaw !== 'false') {
    throw new Error(`[SyncPolicy] Invalid ENABLE_AUTO_SYNC="${autoRaw}". Must be "true" or "false".`);
  }
  const enableAutoSync = autoRaw === 'true';

  const cooldownHours = parsePositiveFloat(process.env.SYNC_COOLDOWN_HOURS, 6, 'SYNC_COOLDOWN_HOURS', 0, 168);
  const maxUserSyncsPerDay = parsePositiveInt(process.env.MAX_USER_SYNCS_PER_DAY, 4, 'MAX_USER_SYNCS_PER_DAY', 0, 1000);
  const quotaWindowHours = parsePositiveFloat(process.env.SYNC_QUOTA_WINDOW_HOURS, 24, 'SYNC_QUOTA_WINDOW_HOURS', 0.01, 168);

  const maxConcurrentSyncJobs = parsePositiveInt(
    process.env.MAX_CONCURRENT_SYNC_JOBS ?? process.env.SYNC_MAX_CONCURRENT_JOBS,
    3,
    'MAX_CONCURRENT_SYNC_JOBS',
    1,
    50
  );
  const maxConcurrentPlatformsPerJob = parsePositiveInt(
    process.env.MAX_CONCURRENT_PLATFORMS_PER_JOB ?? process.env.SYNC_MAX_CONCURRENT_PLATFORMS,
    2,
    'MAX_CONCURRENT_PLATFORMS_PER_JOB',
    1,
    6
  );
  const maxPendingSyncJobs = parsePositiveInt(
    process.env.MAX_PENDING_SYNC_JOBS ?? process.env.SYNC_MAX_PENDING_JOBS,
    50,
    'MAX_PENDING_SYNC_JOBS',
    1,
    5000
  );

  const platformMaxAttempts = parsePositiveInt(process.env.SYNC_PLATFORM_MAX_ATTEMPTS, 3, 'SYNC_PLATFORM_MAX_ATTEMPTS', 1, 10);
  const retryBaseDelayMs = parsePositiveInt(process.env.SYNC_RETRY_BASE_DELAY_MS, 1000, 'SYNC_RETRY_BASE_DELAY_MS', 10, 60000);
  const retryMaxDelayMs = parsePositiveInt(process.env.SYNC_RETRY_MAX_DELAY_MS, 30000, 'SYNC_RETRY_MAX_DELAY_MS', retryBaseDelayMs, 120000);
  const platformTimeoutMs = parsePositiveInt(process.env.SYNC_PLATFORM_TIMEOUT_MS, 30000, 'SYNC_PLATFORM_TIMEOUT_MS', 100, 120000);

  return {
    enableAutoSync,
    cooldownHours,
    cooldownMs: Math.round(cooldownHours * 3600 * 1000),
    maxUserSyncsPerDay,
    quotaWindowHours,
    maxConcurrentSyncJobs,
    maxConcurrentPlatformsPerJob,
    maxPendingSyncJobs,
    platformMaxAttempts,
    retryBaseDelayMs,
    retryMaxDelayMs,
    platformTimeoutMs
  };
}
