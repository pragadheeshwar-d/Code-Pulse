import { describe, it, expect } from 'vitest';
import { BaseCollector } from '../src/collectors/base.collector.js';

class SsrfTestCollector extends BaseCollector {
  readonly platform = 'leetcode' as const;
  async validateUsername() { return true; }
  async fetchProfile() { throw new Error('unused'); }
  async callFetch(url: string) {
    return this.fetchWithTimeout(url, {}, 500);
  }
}

describe('Phase 6 SSRF Edge Cases & URL Validation', () => {
  it('blocks embedded credentials, non-443 ports, IPv6/IPv4 literals, and subdomain lookalikes in production mode', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    process.env.NODE_ENV = 'production';
    delete process.env.VITEST;
    try {
      const collector = new SsrfTestCollector();
      await expect(collector.callFetch('https://user:pass@leetcode.com/u/test')).rejects.toThrow(/embedded credentials/);
      await expect(collector.callFetch('https://leetcode.com:8443/u/test')).rejects.toThrow(/non-standard port/);
      await expect(collector.callFetch('https://[::1]/admin')).rejects.toThrow(/unapproved collector destination/);
      await expect(collector.callFetch('https://leetcode.com.evil.com/u/test')).rejects.toThrow(/unapproved collector destination/);
      await expect(collector.callFetch('http://leetcode.com/u/test')).rejects.toThrow(/non-HTTPS/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.VITEST = prevVitest;
    }
  });

  it('validates redirect Location targets and blocks redirects to internal/unapproved hosts', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    const origFetch = globalThis.fetch;
    process.env.NODE_ENV = 'production';
    delete process.env.VITEST;
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' }
      })) as typeof fetch;
    try {
      const collector = new SsrfTestCollector();
      await expect(collector.callFetch('https://leetcode.com/u/test')).rejects.toThrow(/Blocked non-HTTPS/);
    } finally {
      globalThis.fetch = origFetch;
      process.env.NODE_ENV = prevNodeEnv;
      process.env.VITEST = prevVitest;
    }
  });
});
