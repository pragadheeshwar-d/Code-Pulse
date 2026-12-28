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

describe('Concurrent Failover Deduplication', () => {
  it('deduplicates simultaneous failure reports for the same routingEpoch', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      FAILURE_THRESHOLD: '1'
    });
    const readyFetch = (async () => new Response('ok', { status: 200 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, readyFetch);
    await coord.loadState(1000);

    const r1 = await coord.reportFailureAndMaybeFailover('A', 1, 'TIMEOUT', 2000);
    const r2 = await coord.reportFailureAndMaybeFailover('A', 1, 'TIMEOUT', 2001);
    const r3 = await coord.reportFailureAndMaybeFailover('A', 1, 'TIMEOUT', 2002);

    expect(r1.switched).toBe(true);
    expect(r1.epoch).toBe(2);
    expect(r2.epoch).toBe(2);
    expect(r3.epoch).toBe(2);

    const status = await coord.getStatus(2005);
    expect(status.metrics.failoverCount).toBe(1);
    expect(status.metrics.deduplicatedFailovers).toBe(2);
  });
});
