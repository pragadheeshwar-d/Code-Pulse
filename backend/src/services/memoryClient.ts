import crypto from 'node:crypto';

export interface MemoryClientConfig {
  nodes: string[];
  apiKey: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface MemoryRecord {
  record_id: string;
  user_id: string;
  session_id: string;
  namespace: string;
  content: string;
  metadata: Record<string, unknown>;
  version: number;
  deleted: boolean;
  created_at: string;
  updated_at: string;
  last_log_index: number;
}

export interface WriteMemoryInput {
  record_id?: string;
  user_id: string;
  session_id?: string;
  namespace?: string;
  content: string;
  metadata?: Record<string, unknown>;
  expected_version?: number;
  deleted?: boolean;
  idempotency_key?: string;
}

export class MemoryClient {
  private nodes: string[];
  private apiKey: string;
  private timeoutMs: number;
  private maxRetries: number;

  constructor(config: MemoryClientConfig) {
    this.nodes = config.nodes.map((n) => n.replace(/\/+$/, ''));
    this.apiKey = config.apiKey;
    this.timeoutMs = config.timeoutMs ?? 3000;
    this.maxRetries = config.maxRetries ?? 3;
  }

  public async detectHealthyNodes(): Promise<Array<{ url: string; role: string; leader_id: string | null }>> {
    const results = await Promise.all(
      this.nodes.map(async (url) => {
        try {
          const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) });
          if (!res.ok) return null;
          const data = (await res.json()) as { ok: boolean; role: string; leader_id: string | null };
          return data.ok ? { url, role: data.role, leader_id: data.leader_id } : null;
        } catch {
          return null;
        }
      })
    );
    return results.filter((r): r is { url: string; role: string; leader_id: string | null } => r !== null);
  }

  public async write(input: WriteMemoryInput): Promise<MemoryRecord> {
    const idempotencyKey = input.idempotency_key ?? crypto.randomUUID();
    const payload = { ...input, idempotency_key: idempotencyKey };

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      const healthy = await this.detectHealthyNodes();
      if (healthy.length === 0) {
        throw new Error('No healthy memory nodes available');
      }
      // Prefer leader first
      const ordered = [...healthy].sort((a, b) => (a.role === 'leader' ? -1 : b.role === 'leader' ? 1 : 0));

      for (const node of ordered) {
        try {
          const res = await fetch(`${node.url}/memory/write`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': this.apiKey,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(this.timeoutMs),
          });
          const data = (await res.json()) as { record?: MemoryRecord; error?: string; code?: string };
          if (res.ok && data.record) {
            return data.record;
          }
          // Do not retry client-side conflicts or validation errors
          if (res.status === 400 || res.status === 409) {
            throw new Error(data.error ?? `Memory write rejected (${res.status})`);
          }
          lastError = new Error(data.error ?? `Node ${node.url} returned ${res.status}`);
        } catch (err) {
          if (err instanceof Error && (err.message.includes('Expected version') || err.message.includes('required'))) {
            throw err;
          }
          lastError = err instanceof Error ? err : new Error(String(err));
        }
      }
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
    throw lastError ?? new Error('Memory write failed after retries');
  }

  public async read(params: {
    record_id?: string;
    user_id?: string;
    session_id?: string;
    namespace?: string;
    allowStale?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ records?: MemoryRecord[]; record?: MemoryRecord; total?: number; stale?: boolean }> {
    const qs = new URLSearchParams();
    if (params.record_id) qs.set('record_id', params.record_id);
    if (params.user_id) qs.set('user_id', params.user_id);
    if (params.session_id) qs.set('session_id', params.session_id);
    if (params.namespace) qs.set('namespace', params.namespace);
    if (params.allowStale) qs.set('allowStale', 'true');
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));

    const healthy = await this.detectHealthyNodes();
    for (const node of healthy) {
      try {
        const res = await fetch(`${node.url}/memory/read?${qs.toString()}`, {
          headers: { 'x-api-key': this.apiKey },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (res.ok) {
          return (await res.json()) as { records?: MemoryRecord[]; record?: MemoryRecord; total?: number; stale?: boolean };
        }
      } catch {
        // try next node
      }
    }
    throw new Error('Failed to read memory from any healthy node');
  }

  public async search(params: {
    q: string;
    user_id?: string;
    session_id?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ records: MemoryRecord[]; total: number }> {
    const qs = new URLSearchParams({ q: params.q });
    if (params.user_id) qs.set('user_id', params.user_id);
    if (params.session_id) qs.set('session_id', params.session_id);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));

    const healthy = await this.detectHealthyNodes();
    for (const node of healthy) {
      try {
        const res = await fetch(`${node.url}/memory/search?${qs.toString()}`, {
          headers: { 'x-api-key': this.apiKey },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (res.ok) {
          return (await res.json()) as { records: MemoryRecord[]; total: number };
        }
      } catch {
        // try next node
      }
    }
    throw new Error('Failed to search memory on any healthy node');
  }
}
