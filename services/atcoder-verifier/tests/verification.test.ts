import { describe, it, expect, afterEach, vi } from 'vitest';
import { AtCoderVerificationService } from '../src/services/verification-service.js';
import { verifyResponseSignature } from '../src/services/response-signing.js';

const originalFetch = globalThis.fetch;

describe('AtCoderVerificationService & Signed Responses', () => {
  const signingSecret = 'test_signing_secret_32_characters_long_xyz';
  const token = 'CP-0123456789ABCDEF0123456789ABCDEF';

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns signed verified=true when Affiliation exactly matches token', async () => {
    globalThis.fetch = vi.fn(async () => new Response(`
      <html><head><title>Pragadheeshwar - AtCoder</title></head><body>
        <table><tr><th>Affiliation</th><td>${token}</td></tr></table>
      </body></html>
    `, { status: 200 })) as any;

    const svc = new AtCoderVerificationService(signingSecret);
    const res = await svc.verify({
      challengeId: 'chal_1',
      username: 'Pragadheeshwar',
      expectedToken: token,
      requestId: 'req_1234567890',
      timestamp: Date.now()
    });

    expect(res.payload.verified).toBe(true);
    expect(res.payload.outcome).toBe('VERIFIED');
    expect(verifyResponseSignature(res, signingSecret)).toBe(true);
  });

  it('returns signed verified=false on wrong token and invalidates tampered signatures', async () => {
    globalThis.fetch = vi.fn(async () => new Response(`
      <html><head><title>Pragadheeshwar - AtCoder</title></head><body>
        <table><tr><th>Affiliation</th><td>Some Other Org</td></tr></table>
      </body></html>
    `, { status: 200 })) as any;

    const svc = new AtCoderVerificationService(signingSecret);
    const res = await svc.verify({
      challengeId: 'chal_2',
      username: 'Pragadheeshwar',
      expectedToken: token,
      requestId: 'req_1234567891',
      timestamp: Date.now()
    });

    expect(res.payload.verified).toBe(false);
    expect(res.payload.outcome).toBe('TOKEN_MISMATCH');
    expect(verifyResponseSignature(res, signingSecret)).toBe(true);

    // Tampering with verified flag must fail signature verification
    const tampered = { ...res, payload: { ...res.payload, verified: true } };
    expect(verifyResponseSignature(tampered, signingSecret)).toBe(false);
  });
});
