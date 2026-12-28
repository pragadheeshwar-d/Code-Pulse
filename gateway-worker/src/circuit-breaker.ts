import type { GatewayConfig, ServerState } from './types.js';

export function isUpstreamServerFailure(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export function recordServerSuccess(server: ServerState, now = Date.now()): void {
  server.consecutiveFailures = 0;
  server.lastFailureReason = null;
  server.lastSuccessfulRequestAt = now;
  server.circuitState = 'CLOSED';
  server.circuitOpenedUntil = null;
  if (server.status === 'UNHEALTHY') {
    server.status = 'STANDBY';
  }
}

export function recordServerFailure(
  server: ServerState,
  reason: string,
  config: GatewayConfig,
  now = Date.now()
): boolean {
  server.consecutiveFailures += 1;
  server.lastFailureReason = reason;
  if (server.consecutiveFailures >= config.failureThreshold) {
    server.circuitState = 'OPEN';
    server.circuitOpenedUntil = now + config.cooldownTtlMs;
    server.status = 'UNHEALTHY';
    return true;
  }
  return false;
}

export function isCircuitEligible(server: ServerState, now = Date.now()): boolean {
  if (server.circuitState === 'CLOSED') return true;
  if (server.circuitState === 'OPEN' && server.circuitOpenedUntil !== null && now >= server.circuitOpenedUntil) {
    server.circuitState = 'HALF_OPEN';
    return true;
  }
  return server.circuitState === 'HALF_OPEN';
}
