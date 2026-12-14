export interface RoutedNodeConfig {
  id: string;
  url: string;
}

export interface RoutedNodeState {
  id: string;
  url: string;
  online: boolean;
  ready: boolean;
  role: string | null;
  commit_index: number;
  last_log_index: number;
  last_seen: string | null;
  last_error: string | null;
}

export interface RouterStatus {
  active_server: string | null;
  next_index: number;
  total_routed_requests: number;
  nodes: RoutedNodeState[];
}

export class AlternatingRouter {
  private readonly nodes: Map<string, RoutedNodeState> = new Map();
  private readonly nodeOrder: string[] = [];
  private nextIndex = 0;
  private activeServer: string | null = null;
  private totalRoutedRequests = 0;
  private probeTimer: NodeJS.Timeout | null = null;
  private readonly probeIntervalMs: number;
  private readonly probeTimeoutMs: number;

  constructor(
    nodes: RoutedNodeConfig[],
    options?: { probeIntervalMs?: number; probeTimeoutMs?: number }
  ) {
    this.probeIntervalMs = options?.probeIntervalMs ?? 500;
    this.probeTimeoutMs = options?.probeTimeoutMs ?? 1500;
    for (const node of nodes) {
      this.nodeOrder.push(node.id);
      this.nodes.set(node.id, {
        id: node.id,
        url: node.url.replace(/\/+$/, ''),
        online: false,
        ready: false,
        role: null,
        commit_index: 0,
        last_log_index: 0,
        last_seen: null,
        last_error: null,
      });
    }
  }

  public start(): void {
    if (this.probeTimer) return;
    void this.refreshHealth();
    this.probeTimer = setInterval(() => {
      void this.refreshHealth();
    }, this.probeIntervalMs);
  }

  public stop(): void {
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
  }

  public async refreshHealth(): Promise<void> {
    await Promise.all(
      this.nodeOrder.map(async (id) => {
        const node = this.nodes.get(id)!;
        try {
          const res = await fetch(`${node.url}/health`, {
            method: 'GET',
            signal: AbortSignal.timeout(this.probeTimeoutMs),
          });
          if (!res.ok) {
            node.online = false;
            node.ready = false;
            node.last_error = `HTTP ${res.status}`;
            return;
          }
          const data = (await res.json()) as {
            ok?: boolean;
            ready?: boolean;
            role?: string;
            commit_index?: number;
            last_log_index?: number;
          };
          node.online = Boolean(data.ok);
          node.ready = Boolean(data.ok) && (data.ready ?? true);
          node.role = data.role ?? null;
          node.commit_index = Number(data.commit_index ?? 0);
          node.last_log_index = Number(data.last_log_index ?? 0);
          node.last_seen = new Date().toISOString();
          node.last_error = null;
        } catch (err) {
          node.online = false;
          node.ready = false;
          node.last_error = err instanceof Error ? err.message : 'Probe failed';
        }
      })
    );
  }

  /**
   * Selects the next healthy & READY server in alternating (round-robin) order.
   * Returns null if no server is both online and ready.
   */
  public selectNextServer(): RoutedNodeState | null {
    const count = this.nodeOrder.length;
    if (count === 0) return null;

    for (let offset = 0; offset < count; offset++) {
      const idx = (this.nextIndex + offset) % count;
      const id = this.nodeOrder[idx];
      const node = this.nodes.get(id)!;
      if (node.online && node.ready) {
        this.nextIndex = (idx + 1) % count;
        this.activeServer = node.id;
        this.totalRoutedRequests += 1;
        return node;
      }
    }
    return null;
  }

  /**
   * Forwards a request to the next alternating healthy & ready server.
   * Automatically fails over to another healthy & ready server if the selected one fails.
   */
  public async forwardRequest(
    path: string,
    init?: RequestInit
  ): Promise<{ targetId: string; response: Response }> {
    const tried = new Set<string>();
    const maxAttempts = this.nodeOrder.length;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const target = this.selectNextServer();
      if (!target || tried.has(target.id)) {
        continue;
      }
      tried.add(target.id);
      try {
        const response = await fetch(`${target.url}${path}`, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(4000),
        });
        return { targetId: target.id, response };
      } catch (err) {
        target.online = false;
        target.ready = false;
        target.last_error = err instanceof Error ? err.message : 'Request failed';
      }
    }

    throw new Error('No healthy and ready servers available');
  }

  public getStatus(): RouterStatus {
    return {
      active_server: this.activeServer,
      next_index: this.nextIndex,
      total_routed_requests: this.totalRoutedRequests,
      nodes: this.nodeOrder.map((id) => ({ ...this.nodes.get(id)! })),
    };
  }
}
