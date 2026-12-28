import type { GatewayConfig, ServerState } from './types.js';

export function resetQuotaWindowIfExpired(server: ServerState, config: GatewayConfig, now = Date.now()): void {
  if (config.quotaModel === 'DAILY_QUOTA') {
    if (server.quotaResetAt !== null && now >= server.quotaResetAt) {
      server.runtimeConsumedMs = 0;
      server.runtimeWindowStartedAt = now;
      server.quotaResetAt = nextUtcMidnightMs(now);
      if (server.status === 'COOLDOWN') {
        server.status = 'STANDBY';
        server.cooldownUntil = null;
      }
    }
  } else if (config.quotaModel === 'ROLLING_COOLDOWN') {
    if (server.cooldownUntil !== null && now >= server.cooldownUntil && server.status === 'COOLDOWN') {
      server.runtimeConsumedMs = 0;
      server.runtimeWindowStartedAt = now;
      server.cooldownUntil = null;
      server.status = 'STANDBY';
    }
  }
}

export function nextUtcMidnightMs(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

export function accrueRuntimeMs(server: ServerState, config: GatewayConfig, now = Date.now()): void {
  resetQuotaWindowIfExpired(server, config, now);
  if (server.status === 'ACTIVE' && server.activeSince !== null) {
    const elapsed = Math.max(0, now - server.activeSince);
    server.runtimeConsumedMs += elapsed;
    server.activeSince = now;
  }
}

export function getRemainingRuntimeMs(server: ServerState, config: GatewayConfig): number {
  const effectiveCap = Math.max(0, server.runtimeBudgetMs - config.runtimeReserveMs);
  return Math.max(0, effectiveCap - server.runtimeConsumedMs);
}

export function isServerRuntimeEligible(server: ServerState, config: GatewayConfig, now = Date.now()): boolean {
  resetQuotaWindowIfExpired(server, config, now);
  if (server.status === 'COOLDOWN' && server.cooldownUntil !== null && now < server.cooldownUntil) {
    return false;
  }
  return getRemainingRuntimeMs(server, config) > 0;
}
