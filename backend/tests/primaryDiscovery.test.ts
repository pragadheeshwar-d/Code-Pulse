import { describe, it, expect, vi } from 'vitest';
import { PrimaryDiscoveryManager, isIdempotentMethod, parseCandidateUrls, DEFAULT_PRIMARY_CANDIDATES } from '../../frontend/src/services/primaryDiscovery';

const A = 'https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech';
const B = 'https://5000-agrggxims3std4aztn4zclmmly.instabox.tech';

describe('PrimaryDiscoveryManager', () => {
  it('selects A when A is primary and B is standby (503)', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith(A)) {
        return new Response(JSON.stringify({ ready: true, role: 'primary' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ready: false, role: 'standby' }), { status: 503 });
    });

    const mgr = new PrimaryDiscoveryManager({ candidates: [A, B], fetchImpl: fetchMock as any });
    const selected = await mgr.discoverPrimary();
    expect(selected).toBe(A);
    expect(mgr.getStatus()).toBe('ready');
  });

  it('selects B when B is primary and A is standby', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith(B)) {
        return new Response(JSON.stringify({ ready: true, role: 'primary' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ready: false, role: 'standby' }), { status: 503 });
    });

    const mgr = new PrimaryDiscoveryManager({ candidates: [A, B], fetchImpl: fetchMock as any });
    const selected = await mgr.discoverPrimary();
    expect(selected).toBe(B);
  });

  it('fails closed with OWNERSHIP_CONFLICT if both servers report primary ready', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ready: true, role: 'primary' }), { status: 200 })
    );

    const mgr = new PrimaryDiscoveryManager({ candidates: [A, B], fetchImpl: fetchMock as any });
    await expect(mgr.discoverPrimary()).rejects.toThrow('OWNERSHIP_CONFLICT');
    expect(mgr.getStatus()).toBe('conflict');
    expect(mgr.getCachedPrimary()).toBeNull();
  });

  it('fails closed with NO_PRIMARY_AVAILABLE when neither server is ready', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ready: false, role: 'standby' }), { status: 503 })
    );

    const mgr = new PrimaryDiscoveryManager({ candidates: [A, B], fetchImpl: fetchMock as any });
    await expect(mgr.discoverPrimary()).rejects.toThrow('NO_PRIMARY_AVAILABLE');
    expect(mgr.getStatus()).toBe('unavailable');
  });

  it('deduplicates simultaneous discovery requests', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      calls++;
      if (url.startsWith(A)) {
        return new Response(JSON.stringify({ ready: true, role: 'primary' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ready: false }), { status: 503 });
    });

    const mgr = new PrimaryDiscoveryManager({ candidates: [A, B], fetchImpl: fetchMock as any });
    const [r1, r2, r3] = await Promise.all([
      mgr.discoverPrimary(),
      mgr.discoverPrimary(),
      mgr.discoverPrimary()
    ]);
    expect(r1).toBe(A);
    expect(r2).toBe(A);
    expect(r3).toBe(A);
    expect(calls).toBe(2); // 1 probe per candidate
  });

  it('marks only GET/HEAD/OPTIONS as idempotent', () => {
    expect(isIdempotentMethod('GET')).toBe(true);
    expect(isIdempotentMethod('HEAD')).toBe(true);
    expect(isIdempotentMethod('POST')).toBe(false);
    expect(isIdempotentMethod('PUT')).toBe(false);
    expect(isIdempotentMethod('DELETE')).toBe(false);
  });

  it('parses, trims, deduplicates, and validates VITE_API_CANDIDATES', () => {
    const parsed = parseCandidateUrls(
      ' https://a.instabox.tech/ , http://insecure.example.com , not-a-url , https://a.instabox.tech , http://localhost:5000 '
    );
    expect(parsed).toEqual(['https://a.instabox.tech', 'http://localhost:5000']);
    expect(parseCandidateUrls('')).toEqual(DEFAULT_PRIMARY_CANDIDATES);
  });
});
