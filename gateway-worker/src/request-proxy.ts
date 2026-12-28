import type { GatewayConfig, ServerId } from './types.js';
import { isUpstreamServerFailure } from './circuit-breaker.js';
import { sanitizeForwardHeaders, signGatewayHeaders } from './security.js';
import { logGatewayEvent } from './observability.js';

const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD']);

export function isRequestRetryable(request: Request, url: URL): boolean {
  if (url.pathname.startsWith('/api/auth/callback/')) return false;
  if (SAFE_RETRY_METHODS.has(request.method.toUpperCase())) return true;
  return Boolean(request.headers.get('X-Idempotency-Key'));
}

export interface CoordinatorClient {
  selectTarget: () => Promise<{
    serverId: ServerId | null;
    origin: string;
    epoch: number;
    maintenanceMode: boolean;
    retryAfterSeconds: number;
  }>;
  reportSuccess: (serverId: ServerId) => Promise<void>;
  reportFailure: (
    serverId: ServerId,
    epoch: number,
    reason: string
  ) => Promise<{ switched: boolean; newServerId: ServerId | null; newOrigin: string; epoch: number }>;
}

export async function proxyRequestWithFailover(
  request: Request,
  config: GatewayConfig,
  corsHeaders: Headers,
  coordinator: CoordinatorClient,
  fetchFn: typeof fetch = fetch
): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get('X-CodePulse-Gateway-Hop')) {
    return new Response(
      JSON.stringify({ success: false, error: 'Recursive gateway loop detected', code: 'GATEWAY_LOOP' }),
      { status: 508, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(corsHeaders) } }
    );
  }

  const requestId = request.headers.get('X-Request-Id') || crypto.randomUUID().slice(0, 16);
  const retryable = isRequestRetryable(request, url);
  const bodyBuffer = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();

  let selection = await coordinator.selectTarget();
  if (!selection.serverId || !selection.origin) {
    return new Response(
      JSON.stringify({
        success: false,
        error: selection.maintenanceMode
          ? 'CodePulse is currently in scheduled maintenance.'
          : 'All backend servers are currently unavailable or in cool-down.',
        code: selection.maintenanceMode ? 'MAINTENANCE_MODE' : 'BACKEND_UNAVAILABLE'
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(selection.retryAfterSeconds || 60),
          'X-Request-Id': requestId,
          ...Object.fromEntries(corsHeaders)
        }
      }
    );
  }

  let attempts = 0;
  let currentServerId: ServerId = selection.serverId;
  let currentOrigin = selection.origin;
  let currentEpoch = selection.epoch;

  while (attempts <= config.maxFailoverAttempts) {
    const t0 = Date.now();
    const targetUrl = `${currentOrigin}${url.pathname}${url.search}`;
    const forwardHeaders = sanitizeForwardHeaders(request.headers);
    forwardHeaders.set('X-Request-Id', requestId);
    forwardHeaders.set('X-CodePulse-Gateway-Hop', '1');
    forwardHeaders.set('X-Gateway-Node-Id', currentServerId === 'A' ? 'codepulse' : 'codepulse1');
    forwardHeaders.set('X-Gateway-Routing-Epoch', String(currentEpoch));

    if (config.gatewayOriginSecret) {
      const ts = String(Date.now());
      const sig = await signGatewayHeaders(
        request.method,
        `${url.pathname}${url.search}`,
        requestId,
        ts,
        config.gatewayOriginSecret
      );
      forwardHeaders.set('X-Gateway-Timestamp', ts);
      forwardHeaders.set('X-Gateway-Request-Id', requestId);
      forwardHeaders.set('X-Gateway-Origin-Signature', sig);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    try {
      const upstreamRes = await fetchFn(targetUrl, {
        method: request.method,
        headers: forwardHeaders,
        body: bodyBuffer,
        redirect: 'manual',
        signal: controller.signal
      });
      clearTimeout(timer);

      if (isUpstreamServerFailure(upstreamRes.status)) {
        const failover = await coordinator.reportFailure(currentServerId, currentEpoch, `HTTP_${upstreamRes.status}`);
        logGatewayEvent('warn', 'gateway.upstream.failure', {
          requestId,
          serverId: currentServerId,
          epoch: currentEpoch,
          status: upstreamRes.status,
          switched: failover.switched
        });
        if (retryable && failover.switched && failover.newServerId && failover.newOrigin && attempts < config.maxFailoverAttempts) {
          attempts += 1;
          currentServerId = failover.newServerId;
          currentOrigin = failover.newOrigin;
          currentEpoch = failover.epoch;
          continue;
        }
      } else {
        await coordinator.reportSuccess(currentServerId);
      }

      const respHeaders = new Headers(upstreamRes.headers);
      corsHeaders.forEach((v, k) => respHeaders.set(k, v));
      respHeaders.set('X-Request-Id', requestId);
      respHeaders.set('X-Gateway-Backend', currentServerId);
      respHeaders.set('X-Routing-Epoch', String(currentEpoch));
      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: respHeaders
      });
    } catch (err: any) {
      clearTimeout(timer);
      const reason = err?.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_NETWORK_ERROR';
      const failover = await coordinator.reportFailure(currentServerId, currentEpoch, reason);
      logGatewayEvent('error', 'gateway.upstream.exception', {
        requestId,
        serverId: currentServerId,
        epoch: currentEpoch,
        reason,
        durationMs: Date.now() - t0,
        switched: failover.switched
      });
      if (retryable && failover.switched && failover.newServerId && failover.newOrigin && attempts < config.maxFailoverAttempts) {
        attempts += 1;
        currentServerId = failover.newServerId;
        currentOrigin = failover.newOrigin;
        currentEpoch = failover.epoch;
        continue;
      }
      return new Response(
        JSON.stringify({
          success: false,
          error: retryable
            ? 'CodePulse backend is temporarily unavailable. Please retry.'
            : 'Request outcome uncertain due to upstream timeout/interruption; please verify before retrying.',
          code: reason,
          request_id: requestId
        }),
        {
          status: 504,
          headers: {
            'Content-Type': 'application/json',
            'X-Request-Id': requestId,
            'X-Gateway-Backend': currentServerId,
            'X-Routing-Epoch': String(currentEpoch),
            ...Object.fromEntries(corsHeaders)
          }
        }
      );
    }
  }

  return new Response(
    JSON.stringify({ success: false, error: 'Gateway failover exhausted', code: 'FAILOVER_EXHAUSTED' }),
    { status: 503, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(corsHeaders) } }
  );
}
