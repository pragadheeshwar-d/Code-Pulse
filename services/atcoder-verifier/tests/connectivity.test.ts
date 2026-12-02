import { describe, it, expect, afterEach, vi } from 'vitest';
import { AtCoderClient } from '../src/services/atcoder-client.js';

const originalFetch = globalThis.fetch;

describe('AtCoderClient Connectivity & Error Classification', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns HTML on HTTP 200', async () => {
    globalThis.fetch = vi.fn(async () => new Response('<html><body>ok</body></html>', { status: 200 })) as any;
    const client = new AtCoderClient(5000);
    const res = await client.fetchProfileHtml('Pragadheeshwar');
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.errorCategory).toBe('NONE');
  });

  it('classifies HTTP 403 as ATCODER_FORBIDDEN', async () => {
    globalThis.fetch = vi.fn(async () => new Response('Forbidden', { status: 403 })) as any;
    const client = new AtCoderClient(5000);
    const res = await client.fetchProfileHtml('Pragadheeshwar');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
    expect(res.errorCategory).toBe('ATCODER_FORBIDDEN');
  });

  it('classifies HTTP 404 as USER_NOT_FOUND', async () => {
    globalThis.fetch = vi.fn(async () => new Response('Not Found', { status: 404 })) as any;
    const client = new AtCoderClient(5000);
    const res = await client.fetchProfileHtml('missing_user');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(404);
    expect(res.errorCategory).toBe('USER_NOT_FOUND');
  });

  it('classifies HTTP 429 as ATCODER_RATE_LIMITED', async () => {
    globalThis.fetch = vi.fn(async () => new Response('Too Many Requests', { status: 429 })) as any;
    const client = new AtCoderClient(5000);
    const res = await client.fetchProfileHtml('tourist');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(429);
    expect(res.errorCategory).toBe('ATCODER_RATE_LIMITED');
  });

  it('classifies AbortError as NETWORK_TIMEOUT after bounded retry', async () => {
    globalThis.fetch = vi.fn(async () => {
      const err: any = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }) as any;
    const client = new AtCoderClient(2000);
    const res = await client.fetchProfileHtml('tourist');
    expect(res.ok).toBe(false);
    expect(res.errorCategory).toBe('NETWORK_TIMEOUT');
  });

  it('rejects arbitrary redirect destinations (SSRF safeguard)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('', {
      status: 302,
      headers: { Location: 'http://169.254.169.254/latest/meta-data/' }
    })) as any;
    const client = new AtCoderClient(5000);
    const res = await client.fetchProfileHtml('tourist');
    expect(res.ok).toBe(false);
    expect(res.errorCategory).toBe('ATCODER_UPSTREAM_ERROR');
  });
});
