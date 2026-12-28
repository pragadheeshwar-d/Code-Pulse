import { describe, it, expect } from 'vitest';
import { parseGatewayConfig } from '../src/config.js';
import { proxyRequestWithFailover, isRequestRetryable } from '../src/request-proxy.js';

describe('Request Idempotency & Failover Safety', () => {
  it('never retries POST without X-Idempotency-Key or OAuth callbacks, but retries GET and idempotent POST', () => {
    expect(isRequestRetryable(new Request('https://gw.test/api/stats'), new URL('https://gw.test/api/stats'))).toBe(true);
    expect(isRequestRetryable(new Request('https://gw.test/api/goals', { method: 'POST' }), new URL('https://gw.test/api/goals'))).toBe(false);
    expect(
      isRequestRetryable(
        new Request('https://gw.test/api/goals', { method: 'POST', headers: { 'X-Idempotency-Key': 'k1' } }),
        new URL('https://gw.test/api/goals')
      )
    ).toBe(true);
    expect(
      isRequestRetryable(
        new Request('https://gw.test/api/auth/callback/google'),
        new URL('https://gw.test/api/auth/callback/google')
      )
    ).toBe(false);
  });

  it('does not blind-retry non-idempotent POST on 503', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      MAX_FAILOVER_ATTEMPTS: '1'
    });
    let calls = 0;
    const fetchMock = (async () => {
      calls++;
      return new Response('err', { status: 503 });
    }) as typeof fetch;
    const res = await proxyRequestWithFailover(
      new Request('https://gw.test/api/goals', { method: 'POST', body: '{}' }),
      config,
      new Headers(),
      {
        selectTarget: async () => ({ serverId: 'A', origin: 'http://127.0.0.1:5051', epoch: 1, maintenanceMode: false, retryAfterSeconds: 0 }),
        reportSuccess: async () => {},
        reportFailure: async () => ({ switched: true, newServerId: 'B', newOrigin: 'http://127.0.0.1:5052', epoch: 2 })
      },
      fetchMock
    );
    expect(calls).toBe(1);
    expect(res.status).toBe(503);
  });
});
