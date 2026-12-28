import type { GatewayConfig, GatewayState, ServerId, ServerState, TransitionRecord } from './types.js';
import { accrueRuntimeMs, isServerRuntimeEligible, nextUtcMidnightMs } from './runtime-budget.js';
import { isCircuitEligible } from './circuit-breaker.js';

const MAX_TRANSITION_HISTORY = 100;

function createServerState(id: ServerId, config: GatewayConfig, now: number, active: boolean): ServerState {
  return {
    id,
    nodeId: id === 'A' ? 'codepulse' : 'codepulse1',
    status: active ? 'ACTIVE' : 'STANDBY',
    circuitState: 'CLOSED',
    runtimeConsumedMs: 0,
    runtimeBudgetMs: config.serverRuntimeBudgetMs,
    runtimeWindowStartedAt: now,
    activeSince: active ? now : null,
    cooldownUntil: null,
    circuitOpenedUntil: null,
    lastHealthCheckAt: null,
    lastSuccessfulRequestAt: null,
    consecutiveFailures: 0,
    lastFailureReason: null,
    quotaResetAt: config.quotaModel === 'DAILY_QUOTA' ? nextUtcMidnightMs(now) : null
  };
}

export function createInitialGatewayState(config: GatewayConfig, now = Date.now()): GatewayState {
  return {
    schemaVersion: 1,
    routingEpoch: 1,
    activeServer: 'A',
    servers: {
      A: createServerState('A', config, now, true),
      B: createServerState('B', config, now, false)
    },
    lastRotationAt: now,
    nextRotationAt: now + config.rotationIntervalMs,
    maintenanceMode: false,
    transitionHistory: [
      {
        epoch: 1,
        timestamp: now,
        fromServer: null,
        toServer: 'A',
        reason: 'Initial coordinator bootstrap',
        trigger: 'init'
      }
    ],
    metrics: {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      failoverCount: 0,
      rotationCount: 0,
      deduplicatedFailovers: 0
    },
    updatedAt: now
  };
}

export function getStandbyServerId(active: ServerId | null): ServerId {
  return active === 'A' ? 'B' : 'A';
}

export function isStandbyEligible(
  state: GatewayState,
  standbyId: ServerId,
  config: GatewayConfig,
  now = Date.now()
): boolean {
  const s = state.servers[standbyId];
  return isServerRuntimeEligible(s, config, now) && isCircuitEligible(s, now);
}

export function applyTransition(
  state: GatewayState,
  toServer: ServerId | null,
  reason: string,
  trigger: TransitionRecord['trigger'],
  config: GatewayConfig,
  now = Date.now(),
  markPreviousCooldown = false
): void {
  const fromServer = state.activeServer;
  if (fromServer) {
    const prev = state.servers[fromServer];
    accrueRuntimeMs(prev, config, now);
    prev.activeSince = null;
    if (markPreviousCooldown) {
      prev.status = 'COOLDOWN';
      prev.cooldownUntil = now + config.cooldownTtlMs;
    } else if (prev.status === 'ACTIVE' || prev.status === 'DRAINING') {
      prev.status = 'STANDBY';
    }
  }

  state.activeServer = toServer;
  state.routingEpoch += 1;
  state.lastRotationAt = now;
  state.nextRotationAt = now + config.rotationIntervalMs;
  state.updatedAt = now;

  if (toServer) {
    const next = state.servers[toServer];
    next.status = 'ACTIVE';
    next.activeSince = now;
    next.circuitState = 'CLOSED';
    next.consecutiveFailures = 0;
  }

  if (trigger === 'failover') state.metrics.failoverCount += 1;
  if (trigger === 'scheduled' || trigger === 'quota' || trigger === 'manual') state.metrics.rotationCount += 1;

  state.transitionHistory.push({
    epoch: state.routingEpoch,
    timestamp: now,
    fromServer,
    toServer,
    reason,
    trigger
  });
  if (state.transitionHistory.length > MAX_TRANSITION_HISTORY) {
    state.transitionHistory.splice(0, state.transitionHistory.length - MAX_TRANSITION_HISTORY);
  }
}
