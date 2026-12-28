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

describe('Runtime Budget & Cool-Down Enforcement', () => {
  it('switches from A to B when A exhausts runtime budget minus reserve', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      SERVER_RUNTIME_BUDGET_SECONDS: '100',
      RUNTIME_RESERVE_SECONDS: '20'
    });
    const readyFetch = (async () => new Response('ok', { status: 200 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, readyFetch);
    await coord.loadState(0);

    const t1 = await coord.selectTarget(50_000);
    expect(t1.serverId).toBe('A');

    // 85s >= 80s effective budget (100 - 20 reserve) -> rotate to B
    const t2 = await coord.selectTarget(85_000);
    expect(t2.serverId).toBe('B');
  });
});
