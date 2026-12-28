import type { GatewayConfig, GatewayEnv, QuotaModel, RotationMode } from './types.js';

function isValidBackendOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:')) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return null;
  } catch {
    return null;
  }
}

function numEnv(val: string | undefined, fallback: number, min = 1): number {
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function parseGatewayConfig(env: GatewayEnv): GatewayConfig {
  let originA = env.BACKEND_A_ORIGIN ? isValidBackendOrigin(env.BACKEND_A_ORIGIN) : null;
  let originB = env.BACKEND_B_ORIGIN ? isValidBackendOrigin(env.BACKEND_B_ORIGIN) : null;

  if ((!originA || !originB) && env.BACKEND_ORIGINS) {
    const parts = env.BACKEND_ORIGINS.split(',')
      .map((p) => isValidBackendOrigin(p))
      .filter((p): p is string => Boolean(p));
    if (!originA && parts[0]) originA = parts[0];
    if (!originB && parts[1]) originB = parts[1];
  }

  const rotationModeRaw = (env.ROTATION_MODE || 'hybrid').toLowerCase();
  const rotationMode: RotationMode =
    rotationModeRaw === 'scheduled' || rotationModeRaw === 'failover_only' ? rotationModeRaw : 'hybrid';

  const quotaModelRaw = (env.QUOTA_MODEL || 'DAILY_QUOTA').toUpperCase();
  const quotaModel: QuotaModel =
    quotaModelRaw === 'ROLLING_COOLDOWN' || quotaModelRaw === 'MANUAL_RESET' || quotaModelRaw === 'UNKNOWN'
      ? quotaModelRaw
      : 'DAILY_QUOTA';

  const allowedOrigins = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o && o !== '*');

  return {
    serverAOrigin: originA || '',
    serverBOrigin: originB || '',
    rotationMode,
    rotationIntervalMs: numEnv(env.ROTATION_INTERVAL_SECONDS, 25200) * 1000,
    serverRuntimeBudgetMs: numEnv(env.SERVER_RUNTIME_BUDGET_SECONDS, 28800) * 1000,
    runtimeReserveMs: numEnv(env.RUNTIME_RESERVE_SECONDS, 3600, 0) * 1000,
    quotaModel,
    cooldownTtlMs: numEnv(env.COOLDOWN_TTL_SECONDS, 600) * 1000,
    healthCheckTimeoutMs: numEnv(env.HEALTH_CHECK_TIMEOUT_MS, 3000, 200),
    healthCheckIntervalMs: numEnv(env.HEALTH_CHECK_INTERVAL_SECONDS, 60, 5) * 1000,
    failureThreshold: numEnv(env.FAILURE_THRESHOLD, 2),
    requestTimeoutMs: numEnv(env.REQUEST_TIMEOUT_MS, 15000, 500),
    maxFailoverAttempts: numEnv(env.MAX_FAILOVER_ATTEMPTS, 1, 0),
    drainTimeoutMs: numEnv(env.DRAIN_TIMEOUT_SECONDS, 30) * 1000,
    allowedOrigins,
    gatewayOriginSecret: env.GATEWAY_ORIGIN_SECRET || '',
    opsAuthSecret: env.OPS_AUTH_SECRET || '',
    rotationEnabled: env.ROTATION_ENABLED !== 'false',
    failoverEnabled: env.FAILOVER_ENABLED !== 'false',
    serverLifecycleMode: env.SERVER_LIFECYCLE_MODE === 'http_adapter' ? 'http_adapter' : 'manual',
    lifecycleApiUrl: env.LIFECYCLE_API_URL || '',
    lifecycleApiToken: env.LIFECYCLE_API_TOKEN || ''
  };
}
