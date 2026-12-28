import { describe, it, expect } from 'vitest';
import { parseGatewayConfig } from '../src/config.js';
import { RoutingCoordinator } from '../src/coordinator.js';
import { handleGatewayRequest } from '../src/index.js';

function createMemStorage() {
  const map = new Map<string, unknown>();
  return {
    async get<T>(k: string) { return map.get(k) as T | undefined; },
    async put<T>(k: string, v: T) { map.set(k, v); },
    async setAlarm() {}
  };
}

describe('Gateway Routing', () => {
  it('routes deterministically to Server A by default and validates origins', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      ALLOWED_ORIGINS: 'https://codepulse-tracker.vercel.app'
    });
    const coord = new RoutingCoordinator(createMemStorage(), config);
    const t1 = await coord.selectTarget(1000);
    const t2 = await coord.selectTarget(2000);
    expect(t1.serverId).toBe('A');
    expect(t2.serverId).toBe('A');
    expect(t1.origin).toBe('http://127.0.0.1:5051');
  });

  it('returns 503 when BACKEND_A_ORIGIN or BACKEND_B_ORIGIN is missing', async () => {
    const res = await handleGatewayRequest(new Request('https://gw.example.com/api/stats'), {});
    expect(res.status).toBe(503);
  });
});
