import {
  createInitialFailoverRecord,
  evaluateFailoverState,
  FailoverRecord,
  NodeProbeResult
} from './stateMachine';

export interface Env {
  FAILOVER_KV?: KVNamespace;
  PRIMARY_URL: string;
  BACKUP_URL?: string;
  EXPECTED_VERSION?: string;
  FAILURE_THRESHOLD?: string;
  RECOVERY_THRESHOLD?: string;
  PROBE_TIMEOUT_MS?: string;
  WAKE_RETRY_DELAY_MS?: string;
  FAILOVER_ADMIN_TOKEN?: string;
  INSTABOX_API_KEY_PRIMARY?: string;
  INSTABOX_MACHINE_ID_PRIMARY?: string;
}

const STATE_KEY = 'codepulse:failover:state';

async function loadState(env: Env): Promise<FailoverRecord> {
  if (!env.FAILOVER_KV) {
    return createInitialFailoverRecord();
  }
  const raw = await env.FAILOVER_KV.get(STATE_KEY, 'json');
  if (raw && typeof raw === 'object' && 'state' in raw) {
    return raw as FailoverRecord;
  }
  return createInitialFailoverRecord();
}

async function saveState(env: Env, record: FailoverRecord): Promise<void> {
  if (env.FAILOVER_KV) {
    await env.FAILOVER_KV.put(STATE_KEY, JSON.stringify(record));
  }
}

async function fetchInstaboxMachineCooldown(
  apiKey: string | undefined,
  machineId: string | undefined
): Promise<{ inCooldown: boolean; cooldownUntil?: string | null; detail?: string }> {
  if (!apiKey || !machineId) return { inCooldown: false };
  try {
    const res = await fetch(`https://api.instabox.sh/v1/machines/${encodeURIComponent(machineId)}`, {
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json'
      }
    });
    if (!res.ok) return { inCooldown: false };
    const data: any = await res.json();
    const status = String(data?.status || data?.state || '').toLowerCase();
    const cooldownUntil = data?.cooldown_until || data?.cooldownUntil || data?.wake_at || null;
    if (status.includes('cooldown') || Boolean(cooldownUntil)) {
      return {
        inCooldown: true,
        cooldownUntil,
        detail: `InstaBox machine status=${status}`
      };
    }
    return { inCooldown: false };
  } catch {
    return { inCooldown: false };
  }
}

async function probeOrigin(
  baseUrl: string | undefined,
  timeoutMs: number,
  instaboxApiKey?: string,
  instaboxMachineId?: string
): Promise<NodeProbeResult> {
  if (!baseUrl) {
    return { ok: false, outcome: 'network_error', detail: 'Origin URL not configured' };
  }

  const healthUrl = `${baseUrl.replace(/\/+$/, '')}/health`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'CodePulse-Failover-Monitor/1.0' },
      signal: controller.signal
    });

    if (res.status === 429) {
      const ib = await fetchInstaboxMachineCooldown(instaboxApiKey, instaboxMachineId);
      return {
        ok: false,
        outcome: 'cooldown',
        httpStatus: 429,
        cooldownUntil: ib.cooldownUntil || null,
        detail: ib.detail || 'HTTP 429 rate-limit / cooldown'
      };
    }

    if (!res.ok) {
      const ib = await fetchInstaboxMachineCooldown(instaboxApiKey, instaboxMachineId);
      if (ib.inCooldown) {
        return {
          ok: false,
          outcome: 'cooldown',
          httpStatus: res.status,
          cooldownUntil: ib.cooldownUntil || null,
          detail: ib.detail || `HTTP ${res.status} during cooldown`
        };
      }
      return {
        ok: false,
        outcome: 'app_error',
        httpStatus: res.status,
        detail: `HTTP ${res.status}`
      };
    }

    const body: any = await res.json().catch(() => null);
    if (!body || body.status !== 'ok') {
      return {
        ok: false,
        outcome: 'app_error',
        httpStatus: res.status,
        detail: 'Invalid /health payload'
      };
    }

    return {
      ok: true,
      outcome: 'healthy',
      httpStatus: res.status,
      version: typeof body.version === 'string' ? body.version : null
    };
  } catch (err: any) {
    const ib = await fetchInstaboxMachineCooldown(instaboxApiKey, instaboxMachineId);
    if (ib.inCooldown) {
      return {
        ok: false,
        outcome: 'cooldown',
        cooldownUntil: ib.cooldownUntil || null,
        detail: ib.detail || 'Platform cooldown'
      };
    }

    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      outcome: isAbort ? 'sleeping_wake_timeout' : 'network_error',
      detail: err?.message || 'Probe failed'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runHealthEvaluation(env: Env): Promise<FailoverRecord> {
  const timeoutMs = Number(env.PROBE_TIMEOUT_MS || 6000);
  const failureThreshold = Number(env.FAILURE_THRESHOLD || 3);
  const recoveryThreshold = Number(env.RECOVERY_THRESHOLD || 3);

  const prev = await loadState(env);
  const primary = await probeOrigin(
    env.PRIMARY_URL,
    timeoutMs,
    env.INSTABOX_API_KEY_PRIMARY,
    env.INSTABOX_MACHINE_ID_PRIMARY
  );

  // Only probe backup when primary is not healthy or when currently on backup
  const needsBackupProbe = !primary.ok || prev.activeOrigin === 'backup' || prev.state === 'PRIMARY_RECOVERING';
  const backup = needsBackupProbe && env.BACKUP_URL
    ? await probeOrigin(env.BACKUP_URL, timeoutMs)
    : null;

  let next = evaluateFailoverState(prev, primary, backup, {
    failureThreshold,
    recoveryThreshold,
    expectedVersion: env.EXPECTED_VERSION || null
  });

  // Automatically finalize FAILBACK_PENDING -> PRIMARY_ACTIVE once primary passed recovery threshold
  if (next.state === 'FAILBACK_PENDING') {
    next = evaluateFailoverState(next, primary, backup, {
      failureThreshold,
      recoveryThreshold,
      expectedVersion: env.EXPECTED_VERSION || null
    });
  }

  await saveState(env, next);
  return next;
}

async function forwardRequest(request: Request, targetBaseUrl: string): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, targetBaseUrl);

  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', incomingUrl.host);
  headers.set('X-Forwarded-Proto', incomingUrl.protocol.replace(':', ''));

  return fetch(targetUrl.toString(), {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual'
  });
}

function isAuthorizedAdmin(request: Request, env: Env): boolean {
  if (!env.FAILOVER_ADMIN_TOKEN) return false;
  const auth = request.headers.get('Authorization') || '';
  return auth === `Bearer ${env.FAILOVER_ADMIN_TOKEN}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Admin / observability endpoints
    if (url.pathname.startsWith('/_failover/')) {
      if (!isAuthorizedAdmin(request, env)) {
        return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
      if (url.pathname === '/_failover/status' && request.method === 'GET') {
        const state = await loadState(env);
        return Response.json({ success: true, data: state });
      }
      if (url.pathname === '/_failover/probe' && request.method === 'POST') {
        const state = await runHealthEvaluation(env);
        return Response.json({ success: true, data: state });
      }
      if (url.pathname === '/_failover/switch' && request.method === 'POST') {
        const body: any = await request.json().catch(() => ({}));
        const target = body?.target === 'backup' ? 'backup' : 'primary';
        if (target === 'backup' && !env.BACKUP_URL) {
          return Response.json({ success: false, error: 'BACKUP_URL is not configured' }, { status: 400 });
        }
        const prev = await loadState(env);
        const now = new Date().toISOString();
        const updated: FailoverRecord = {
          ...prev,
          state: target === 'backup' ? 'BACKUP_ACTIVE' : 'PRIMARY_ACTIVE',
          activeOrigin: target,
          lastTransitionAt: now,
          lastReason: 'Manual admin switch'
        };
        await saveState(env, updated);
        return Response.json({ success: true, data: updated });
      }
      return Response.json({ success: false, error: 'Not found' }, { status: 404 });
    }

    const record = await loadState(env);
    if (record.activeOrigin === 'none') {
      return Response.json(
        {
          success: false,
          code: 'BOTH_UNAVAILABLE',
          state: record.state,
          message: 'CodePulse API is temporarily unavailable on both primary and backup origins.',
          cooldownUntil: record.cooldownUntil
        },
        { status: 503 }
      );
    }

    const activeBase = record.activeOrigin === 'backup' && env.BACKUP_URL
      ? env.BACKUP_URL
      : env.PRIMARY_URL;

    try {
      const response = await forwardRequest(request, activeBase);
      if (response.status >= 502 && response.status <= 504 && record.activeOrigin === 'primary') {
        // Retry once after wake delay in case primary was idle-sleeping
        const wakeDelay = Number(env.WAKE_RETRY_DELAY_MS || 3000);
        await new Promise((r) => setTimeout(r, wakeDelay));
        const retryRes = await forwardRequest(request, env.PRIMARY_URL);
        if (retryRes.status < 502) {
          return retryRes;
        }
        if (env.BACKUP_URL) {
          const updated = await runHealthEvaluation(env);
          if (updated.activeOrigin === 'backup') {
            return forwardRequest(request, env.BACKUP_URL);
          }
        }
      }
      return response;
    } catch {
      if (record.activeOrigin === 'primary' && env.BACKUP_URL) {
        const updated = await runHealthEvaluation(env);
        if (updated.activeOrigin === 'backup') {
          return forwardRequest(request, env.BACKUP_URL);
        }
      }
      return Response.json(
        {
          success: false,
          code: 'ORIGIN_UNREACHABLE',
          message: 'Upstream origin did not respond.'
        },
        { status: 503 }
      );
    }
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runHealthEvaluation(env));
  }
};
