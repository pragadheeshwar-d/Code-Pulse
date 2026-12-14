export type DiscoveryStatus = 'idle' | 'discovering' | 'ready' | 'unavailable' | 'conflict';

export interface ReadyProbeResponse {
  ready?: boolean;
  role?: string;
  epoch?: number;
}

export interface DiscoveryOptions {
  candidates?: string[];
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export const DEFAULT_PRIMARY_CANDIDATES = [
  'https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech',
  'https://5000-agrggxims3std4aztn4zclmmly.instabox.tech'
];

export function parseCandidateUrls(raw?: string): string[] {
  if (!raw || !raw.trim()) return [...DEFAULT_PRIMARY_CANDIDATES];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const u = new URL(trimmed);
      const isLocalHttp = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
      if (u.protocol !== 'https:' && !isLocalHttp) continue;
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        valid.push(trimmed);
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return valid.length > 0 ? valid : [...DEFAULT_PRIMARY_CANDIDATES];
}

export function isIdempotentMethod(method?: string): boolean {
  const m = (method || 'GET').toUpperCase();
  return m === 'GET' || m === 'HEAD' || m === 'OPTIONS';
}

export class PrimaryDiscoveryManager {
  private candidates: string[];
  private timeoutMs: number;
  private fetchImpl: typeof fetch;
  private cachedPrimary: string | null = null;
  private status: DiscoveryStatus = 'idle';
  private inFlight: Promise<string> | null = null;

  constructor(opts: DiscoveryOptions = {}) {
    const envCandidates =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_CANDIDATES
        ? parseCandidateUrls((import.meta as any).env.VITE_API_CANDIDATES)
        : DEFAULT_PRIMARY_CANDIDATES;
    this.candidates = (opts.candidates || envCandidates).map((u) => u.replace(/\/+$/, ''));
    this.timeoutMs = opts.timeoutMs ?? 4000;
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
  }

  getStatus(): DiscoveryStatus {
    return this.status;
  }

  getCachedPrimary(): string | null {
    return this.cachedPrimary;
  }

  invalidate(): void {
    this.cachedPrimary = null;
    if (this.status === 'ready') {
      this.status = 'idle';
    }
  }

  private async probeCandidate(baseUrl: string): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${baseUrl}/health/ready`, {
        method: 'GET',
        credentials: 'include',
        signal: controller.signal
      });
      if (res.status !== 200) return false;
      const body = (await res.json().catch(() => null)) as ReadyProbeResponse | null;
      return Boolean(body && body.ready === true && (body.role || '').toLowerCase() === 'primary');
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async discoverPrimary(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedPrimary) {
      return this.cachedPrimary;
    }
    if (this.inFlight) {
      return this.inFlight;
    }

    this.status = 'discovering';
    this.inFlight = (async () => {
      const results = await Promise.all(
        this.candidates.map(async (url) => ({ url, ok: await this.probeCandidate(url) }))
      );
      const readyNodes = results.filter((r) => r.ok).map((r) => r.url);

      if (readyNodes.length > 1) {
        this.cachedPrimary = null;
        this.status = 'conflict';
        throw new Error('OWNERSHIP_CONFLICT: Multiple nodes reported primary readiness');
      }
      if (readyNodes.length === 0) {
        this.cachedPrimary = null;
        this.status = 'unavailable';
        throw new Error('NO_PRIMARY_AVAILABLE: Neither server is ready');
      }

      this.cachedPrimary = readyNodes[0];
      this.status = 'ready';
      return this.cachedPrimary;
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }
}

export const primaryDiscovery = new PrimaryDiscoveryManager();
