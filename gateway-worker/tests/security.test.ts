import { describe, it, expect } from 'vitest';
import { buildStrictCorsHeaders, sanitizeForwardHeaders, isOpsAuthorized } from '../src/security.js';
import { parseGatewayConfig } from '../src/config.js';
import { proxyRequestWithFailover } from '../src/request-proxy.js';

describe('Gateway Security', () => {
  it('enforces exact CORS origin allowlist and never emits wildcard', () => {
    const h1 = buildStrictCorsHeaders('https://codepulse-tracker.vercel.app', ['https://codepulse-tracker.vercel.app']);
    expect(h1.get('Access-Control-Allow-Origin')).toBe('https://codepulse-tracker.vercel.app');
    const h2 = buildStrictCorsHeaders('https://evil.example.com', ['https://codepulse-tracker.vercel.app']);
    expect(h2.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('strips spoofed internal gateway headers', () => {
    const reqHeaders = new Headers({
      Authorization: 'Bearer tok',
      'X-Gateway-Origin-Signature': 'spoofed',
      'X-Gateway-Node-Id': 'spoofed'
    });
    const clean = sanitizeForwardHeaders(reqHeaders);
    expect(clean.get('Authorization')).toBe('Bearer tok');
    expect(clean.get('X-Gateway-Origin-Signature')).toBeNull();
    expect(clean.get('X-Gateway-Node-Id')).toBeNull();
  });

  it('requires OPS_AUTH_SECRET for /_ops endpoints and blocks recursive gateway loops', async () => {
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: 'http://127.0.0.1:5051',
      BACKEND_B_ORIGIN: 'http://127.0.0.1:5052',
      OPS_AUTH_SECRET: 'super-secret-ops-key'
    });
    expect(isOpsAuthorized(new Request('https://gw.test/_ops/status'), config)).toBe(false);
    expect(isOpsAuthorized(new Request('https://gw.test/_ops/status', { headers: { Authorization: 'Bearer super-secret-ops-key' } }), config)).toBe(true);

    const loopRes = await proxyRequestWithFailover(
      new Request('https://gw.test/api/stats', { headers: { 'X-CodePulse-Gateway-Hop': '1' } }),
      config,
      new Headers(),
      {
        selectTarget: async () => ({ serverId: 'A', origin: 'http://127.0.0.1:5051', epoch: 1, maintenanceMode: false, retryAfterSeconds: 0 }),
        reportSuccess: async () => {},
        reportFailure: async () => ({ switched: false, newServerId: 'A', newOrigin: 'http://127.0.0.1:5051', epoch: 1 })
      }
    );
    expect(loopRes.status).toBe(508);
  });
});
