export interface AtCoderFetchResult {
  ok: boolean;
  status: number | null;
  html: string | null;
  finalUrl: string | null;
  latencyMs: number;
  errorCategory:
    | 'NONE'
    | 'USER_NOT_FOUND'
    | 'ATCODER_FORBIDDEN'
    | 'ATCODER_RATE_LIMITED'
    | 'ATCODER_UPSTREAM_ERROR'
    | 'NETWORK_TIMEOUT'
    | 'NETWORK_ERROR';
  errorMessage?: string;
}

const ATCODER_ORIGIN = 'https://atcoder.jp';
const USERNAME_REGEX = /^[A-Za-z0-9_]{1,32}$/;

export class AtCoderClient {
  constructor(private timeoutMs: number = 8000) {}

  async fetchProfileHtml(username: string): Promise<AtCoderFetchResult> {
    const clean = username.trim();
    if (!USERNAME_REGEX.test(clean)) {
      return {
        ok: false,
        status: null,
        html: null,
        finalUrl: null,
        latencyMs: 0,
        errorCategory: 'USER_NOT_FOUND',
        errorMessage: 'Invalid AtCoder username format.'
      };
    }

    const targetUrl = `${ATCODER_ORIGIN}/users/${encodeURIComponent(clean)}`;
    const maxAttempts = 2; // Bounded retry (initial + 1 retry on 5xx/timeout)

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const start = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
          }
        });
        clearTimeout(timer);
        const latencyMs = Date.now() - start;

        // Prevent arbitrary redirect destinations (SSRF/open-redirect safeguard)
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location') || '';
          if (!location.startsWith(`${ATCODER_ORIGIN}/users/`) && !location.startsWith('/users/')) {
            return {
              ok: false,
              status: res.status,
              html: null,
              finalUrl: location,
              latencyMs,
              errorCategory: 'ATCODER_UPSTREAM_ERROR',
              errorMessage: 'Unexpected redirect from AtCoder profile endpoint.'
            };
          }
        }

        if (res.status === 404) {
          return {
            ok: false,
            status: 404,
            html: null,
            finalUrl: res.url || targetUrl,
            latencyMs,
            errorCategory: 'USER_NOT_FOUND',
            errorMessage: `AtCoder user '${clean}' was not found.`
          };
        }

        if (res.status === 403) {
          return {
            ok: false,
            status: 403,
            html: null,
            finalUrl: res.url || targetUrl,
            latencyMs,
            errorCategory: 'ATCODER_FORBIDDEN',
            errorMessage: 'AtCoder returned HTTP 403 Forbidden.'
          };
        }

        if (res.status === 429) {
          return {
            ok: false,
            status: 429,
            html: null,
            finalUrl: res.url || targetUrl,
            latencyMs,
            errorCategory: 'ATCODER_RATE_LIMITED',
            errorMessage: 'AtCoder rate limited the verification request (HTTP 429).'
          };
        }

        if (res.status >= 500) {
          if (attempt < maxAttempts) {
            await new Promise(r => setTimeout(r, 400));
            continue;
          }
          return {
            ok: false,
            status: res.status,
            html: null,
            finalUrl: res.url || targetUrl,
            latencyMs,
            errorCategory: 'ATCODER_UPSTREAM_ERROR',
            errorMessage: `AtCoder upstream returned HTTP ${res.status}.`
          };
        }

        if (!res.ok) {
          return {
            ok: false,
            status: res.status,
            html: null,
            finalUrl: res.url || targetUrl,
            latencyMs,
            errorCategory: 'ATCODER_UPSTREAM_ERROR',
            errorMessage: `AtCoder returned HTTP ${res.status}.`
          };
        }

        const html = await res.text();
        return {
          ok: true,
          status: res.status,
          html,
          finalUrl: res.url || targetUrl,
          latencyMs,
          errorCategory: 'NONE'
        };
      } catch (err: any) {
        clearTimeout(timer);
        const latencyMs = Date.now() - start;
        if (err?.name === 'AbortError') {
          if (attempt < maxAttempts) {
            await new Promise(r => setTimeout(r, 300));
            continue;
          }
          return {
            ok: false,
            status: null,
            html: null,
            finalUrl: null,
            latencyMs,
            errorCategory: 'NETWORK_TIMEOUT',
            errorMessage: `AtCoder request timed out after ${this.timeoutMs}ms.`
          };
        }
        return {
          ok: false,
          status: null,
          html: null,
          finalUrl: null,
          latencyMs,
          errorCategory: 'NETWORK_ERROR',
          errorMessage: err?.message || 'Network error connecting to AtCoder.'
        };
      }
    }

    return {
      ok: false,
      status: null,
      html: null,
      finalUrl: null,
      latencyMs: 0,
      errorCategory: 'NETWORK_ERROR',
      errorMessage: 'AtCoder fetch failed after bounded retries.'
    };
  }
}
