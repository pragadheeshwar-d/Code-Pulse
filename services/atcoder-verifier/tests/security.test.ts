import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createVerifierApp } from '../src/app.js';
import { clearReplayCache } from '../src/middleware/service-auth.js';

const originalFetch = globalThis.fetch;

describe('AtCoder Verifier Service Security', () => {
  const serviceSecret = 'test_service_secret_32_characters_long_abc';
  const signingSecret = 'test_signing_secret_32_characters_long_xyz';
  const token = 'CP-0123456789ABCDEF0123456789ABCDEF';

  beforeEach(() => {
    clearReplayCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated and invalid-secret requests with 401/403', async () => {
    const app = createVerifierApp({ serviceSecret, signingSecret });
    const server = app.listen(0);
    const port = (server.address() as any).port;

    try {
      const noAuth = await fetch(`http://127.0.0.1:${port}/internal/atcoder/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      expect(noAuth.status).toBe(401);

      const badAuth = await fetch(`http://127.0.0.1:${port}/internal/atcoder/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer wrong_secret'
        },
        body: JSON.stringify({})
      });
      expect(badAuth.status).toBe(403);
    } finally {
      server.close();
    }
  });

  it('rejects expired timestamps and replayed requestId', async () => {
    const realFetch = originalFetch;
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      if (String(url).includes('atcoder.jp')) {
        return new Response(`
          <html><head><title>Pragadheeshwar - AtCoder</title></head><body>
            <table><tr><th>Affiliation</th><td>${token}</td></tr></table>
          </body></html>
        `, { status: 200 });
      }
      return realFetch(url, init);
    }) as any;

    const app = createVerifierApp({ serviceSecret, signingSecret });
    const server = app.listen(0);
    const port = (server.address() as any).port;

    try {
      const staleRes = await fetch(`http://127.0.0.1:${port}/internal/atcoder/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serviceSecret}`
        },
        body: JSON.stringify({
          challengeId: 'chal_stale',
          username: 'Pragadheeshwar',
          expectedToken: token,
          requestId: 'req_stale_12345',
          timestamp: Date.now() - 10 * 60 * 1000
        })
      });
      expect(staleRes.status).toBe(401);

      const validBody = {
        challengeId: 'chal_replay',
        username: 'Pragadheeshwar',
        expectedToken: token,
        requestId: 'req_unique_12345',
        timestamp: Date.now()
      };

      const first = await fetch(`http://127.0.0.1:${port}/internal/atcoder/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serviceSecret}`
        },
        body: JSON.stringify(validBody)
      });
      expect(first.status).toBe(200);

      const replay = await fetch(`http://127.0.0.1:${port}/internal/atcoder/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serviceSecret}`
        },
        body: JSON.stringify(validBody)
      });
      expect(replay.status).toBe(409);
    } finally {
      server.close();
    }
  });
});
