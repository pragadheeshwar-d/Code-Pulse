import type { ServerId } from './types.js';

export type ProviderOperationalState = 'UNKNOWN' | 'OFFLINE' | 'STARTING' | 'RUNNING' | 'STOPPING' | 'RATE_LIMITED' | 'ERROR';

export interface LifecycleCapabilities {
  provider: string;
  supportsStart: boolean;
  supportsStop: boolean;
  supportsStatus: boolean;
  automationMode: 'manual' | 'http_adapter' | 'fake_test';
}

export interface ProviderServerStatus {
  serverId: ServerId;
  nodeId: 'codepulse' | 'codepulse1';
  state: ProviderOperationalState;
  observedAt: number;
  reason?: string;
}

export interface LifecycleOpResult {
  ok: boolean;
  state: ProviderOperationalState;
  reason?: string;
  retryAfterMs?: number;
}

export interface ProviderLifecycleAdapter {
  getCapabilities(): LifecycleCapabilities;
  getServerStatus(serverId: ServerId): Promise<ProviderServerStatus>;
  startServer(serverId: ServerId): Promise<LifecycleOpResult>;
  stopServer(serverId: ServerId): Promise<LifecycleOpResult>;
}

/**
 * Default manual lifecycle adapter when hosting provider APIs do not support
 * automated start/stop or live lifecycle automation is disabled.
 */
export class ManualLifecycleAdapter implements ProviderLifecycleAdapter {
  getCapabilities(): LifecycleCapabilities {
    return {
      provider: 'manual',
      supportsStart: false,
      supportsStop: false,
      supportsStatus: false,
      automationMode: 'manual'
    };
  }

  async getServerStatus(serverId: ServerId): Promise<ProviderServerStatus> {
    return {
      serverId,
      nodeId: serverId === 'A' ? 'codepulse' : 'codepulse1',
      state: 'UNKNOWN',
      observedAt: Date.now(),
      reason: 'MANUAL_LIFECYCLE_MODE'
    };
  }

  async startServer(_serverId: ServerId): Promise<LifecycleOpResult> {
    return { ok: false, state: 'UNKNOWN', reason: 'MANUAL_INTERVENTION_REQUIRED' };
  }

  async stopServer(_serverId: ServerId): Promise<LifecycleOpResult> {
    return { ok: false, state: 'UNKNOWN', reason: 'MANUAL_INTERVENTION_REQUIRED' };
  }
}

/**
 * Bounded HTTP lifecycle adapter for externally managed control-plane endpoints.
 */
export class HttpLifecycleAdapter implements ProviderLifecycleAdapter {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly timeoutMs = 5000,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  getCapabilities(): LifecycleCapabilities {
    return {
      provider: 'http_adapter',
      supportsStart: true,
      supportsStop: true,
      supportsStatus: true,
      automationMode: 'http_adapter'
    };
  }

  private async call(path: string, method: 'GET' | 'POST'): Promise<{ ok: boolean; status: number; body: any }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`${this.baseUrl.replace(/\/+$/, '')}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {})
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, body };
    } catch (err: any) {
      clearTimeout(timer);
      return { ok: false, status: 0, body: { error: err?.name === 'AbortError' ? 'LIFECYCLE_TIMEOUT' : 'LIFECYCLE_NETWORK_ERROR' } };
    }
  }

  async getServerStatus(serverId: ServerId): Promise<ProviderServerStatus> {
    const nodeId = serverId === 'A' ? 'codepulse' : 'codepulse1';
    const res = await this.call(`/servers/${nodeId}/status`, 'GET');
    return {
      serverId,
      nodeId,
      state: res.ok && res.body?.state ? res.body.state : 'UNKNOWN',
      observedAt: Date.now(),
      reason: res.ok ? undefined : res.body?.error || `HTTP_${res.status}`
    };
  }

  async startServer(serverId: ServerId): Promise<LifecycleOpResult> {
    const nodeId = serverId === 'A' ? 'codepulse' : 'codepulse1';
    const res = await this.call(`/servers/${nodeId}/start`, 'POST');
    if (res.status === 429) {
      return { ok: false, state: 'RATE_LIMITED', reason: 'PROVIDER_RATE_LIMITED', retryAfterMs: 60_000 };
    }
    return {
      ok: res.ok,
      state: res.ok ? 'RUNNING' : 'ERROR',
      reason: res.ok ? undefined : res.body?.error || `HTTP_${res.status}`
    };
  }

  async stopServer(serverId: ServerId): Promise<LifecycleOpResult> {
    const nodeId = serverId === 'A' ? 'codepulse' : 'codepulse1';
    const res = await this.call(`/servers/${nodeId}/stop`, 'POST');
    return {
      ok: res.ok,
      state: res.ok ? 'OFFLINE' : 'ERROR',
      reason: res.ok ? undefined : res.body?.error || `HTTP_${res.status}`
    };
  }
}

/**
 * Deterministic in-memory lifecycle adapter for isolated unit, fault-injection, and soak tests.
 */
export class FakeLifecycleAdapter implements ProviderLifecycleAdapter {
  public states: Record<ServerId, ProviderOperationalState> = { A: 'RUNNING', B: 'OFFLINE' };
  public failStartFor: Set<ServerId> = new Set();
  public failStopFor: Set<ServerId> = new Set();
  public rateLimitStartFor: Set<ServerId> = new Set();
  public calls: Array<{ op: 'status' | 'start' | 'stop'; serverId: ServerId; at: number }> = [];

  getCapabilities(): LifecycleCapabilities {
    return {
      provider: 'fake_test',
      supportsStart: true,
      supportsStop: true,
      supportsStatus: true,
      automationMode: 'fake_test'
    };
  }

  async getServerStatus(serverId: ServerId): Promise<ProviderServerStatus> {
    this.calls.push({ op: 'status', serverId, at: Date.now() });
    return {
      serverId,
      nodeId: serverId === 'A' ? 'codepulse' : 'codepulse1',
      state: this.states[serverId],
      observedAt: Date.now()
    };
  }

  async startServer(serverId: ServerId): Promise<LifecycleOpResult> {
    this.calls.push({ op: 'start', serverId, at: Date.now() });
    if (this.rateLimitStartFor.has(serverId)) {
      return { ok: false, state: 'RATE_LIMITED', reason: 'PROVIDER_RATE_LIMITED', retryAfterMs: 60_000 };
    }
    if (this.failStartFor.has(serverId)) {
      this.states[serverId] = 'ERROR';
      return { ok: false, state: 'ERROR', reason: 'FAKE_START_FAILED' };
    }
    this.states[serverId] = 'RUNNING';
    return { ok: true, state: 'RUNNING' };
  }

  async stopServer(serverId: ServerId): Promise<LifecycleOpResult> {
    this.calls.push({ op: 'stop', serverId, at: Date.now() });
    if (this.failStopFor.has(serverId)) {
      return { ok: false, state: 'ERROR', reason: 'FAKE_STOP_FAILED' };
    }
    this.states[serverId] = 'OFFLINE';
    return { ok: true, state: 'OFFLINE' };
  }
}
