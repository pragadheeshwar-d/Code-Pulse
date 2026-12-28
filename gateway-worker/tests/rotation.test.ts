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

describe('Scheduled & Manual Rotation', () => {
  it('rotates A -> B -> A only when interval elapses and standby is ready', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      ROTATION_INTERVAL_SECONDS: '100',
      COOLDOWN_TTL_SECONDS: '10'
    });
    const fakeFetch = (async () => new Response(JSON.stringify({ ready: true }), { status: 200 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, fakeFetch);
    await coord.loadState(1000);

    // Too early
    const early = await coord.runScheduledRotation(50_000);
    expect(early.rotated).toBe(false);
    expect(early.activeServer).toBe('A');

    // Interval elapsed -> A to B
    const rot1 = await coord.runScheduledRotation(102_000);
    expect(rot1.rotated).toBe(true);
    expect(rot1.activeServer).toBe('B');

    // Next interval -> B to A (after A cooldown 10s elapsed)
    const rot2 = await coord.runScheduledRotation(205_000);
    expect(rot2.rotated).toBe(true);
    expect(rot2.activeServer).toBe('A');
  });

  it('cancels rotation when standby fails readiness', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      ROTATION_INTERVAL_SECONDS: '10'
    });
    const failingFetch = (async () => new Response('unready', { status: 503 })) as typeof fetch;
    const coord = new RoutingCoordinator(createMemStorage(), config, failingFetch);
    await coord.loadState(1000);
    const res = await coord.runScheduledRotation(20_000);
    expect(res.rotated).toBe(false);
    expect(res.activeServer).toBe('A');
  });
});
