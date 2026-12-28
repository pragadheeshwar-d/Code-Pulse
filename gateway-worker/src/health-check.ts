export interface HealthCheckResult {
  ok: boolean;
  status: number | null;
  reason: string | null;
  latencyMs: number;
  dbConnected?: boolean;
  nodeId?: string | null;
  draining?: boolean;
}

export async function checkServerReadiness(
  origin: string,
  timeoutMs = 3000,
  fetchFn: typeof fetch = fetch
): Promise<HealthCheckResult> {
  if (!origin) {
    return { ok: false, status: null, reason: 'ORIGIN_UNCONFIGURED', latencyMs: 0 };
  }
  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(`${origin}/health/ready`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    clearTimeout(timer);
    const body: any = await res.json().catch(() => ({}));
    const dbConnected = typeof body?.dbConnected === 'boolean' ? body.dbConnected : res.status === 200;
    const draining = Boolean(body?.draining);
    const nodeId = typeof body?.nodeId === 'string' ? body.nodeId : null;
    if (res.status === 200) {
      return { ok: true, status: 200, reason: null, latencyMs: Date.now() - t0, dbConnected, nodeId, draining };
    }
    return {
      ok: false,
      status: res.status,
      reason: !dbConnected ? 'DB_UNAVAILABLE' : draining ? 'SERVER_DRAINING' : `HTTP_${res.status}`,
      latencyMs: Date.now() - t0,
      dbConnected,
      nodeId,
      draining
    };
  } catch (err: any) {
    clearTimeout(timer);
    return {
      ok: false,
      status: null,
      reason: err?.name === 'AbortError' ? 'HEALTH_CHECK_TIMEOUT' : err?.message || 'NETWORK_ERROR',
      latencyMs: Date.now() - t0
    };
  }
}
