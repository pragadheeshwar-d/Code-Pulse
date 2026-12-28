import { describe, it, expect } from 'vitest';
import { parseGatewayConfig } from '../src/config.js';
import { RoutingCoordinator } from '../src/coordinator.js';

function createMemStorage() {
  const map = new Map<string, unknown>();
  return {
    async get<T>(k: string) { return map.get(k) as T | undefined; },
    async put<T>(k: string, v: T) { map.set(k, v); },
    async setAlarm() {}
  };
}

describe('Health Failover & Circuit Breaker', () => {
  it('fails over from A to B after failureThreshold when B is ready', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      FAILURE_THRESHOLD: '2'
    });
    const readyFetch = (async () => new Response('ok', { status: 200 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, readyFetch);
    await coord.loadState(1000);

    const f1 = await coord.reportFailureAndMaybeFailover('A', 1, 'HTTP_503', 2000);
    expect(f1.switched).toBe(false);
    const f2 = await coord.reportFailureAndMaybeFailover('A', 1, 'HTTP_503', 3000);
    expect(f2.switched).toBe(true);
    expect(f2.newServerId).toBe('B');
    expect(f2.epoch).toBe(2);
  });

  it('prevents A/B oscillation when both servers fail readiness (shared DB outage)', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      FAILURE_THRESHOLD: '1'
    });
    const unreadyFetch = (async () => new Response('db down', { status: 503 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, unreadyFetch);
    await coord.loadState(1000);

    const f = await coord.reportFailureAndMaybeFailover('A', 1, 'HTTP_503', 2000);
    expect(f.switched).toBe(false);
    expect(f.newServerId).toBeNull();
    const sel = await coord.selectTarget(2500);
    expect(sel.serverId).toBeNull();
  });
});
