import type { GatewayEnv, ServerId } from './types.js';
import { parseGatewayConfig } from './config.js';
import { buildStrictCorsHeaders, isOpsAuthorized } from './security.js';
import { proxyRequestWithFailover, type CoordinatorClient } from './request-proxy.js';
import { RoutingCoordinatorDO } from './coordinator.js';

export { RoutingCoordinatorDO };
export { parseGatewayConfig } from './config.js';
export { RoutingCoordinator } from './coordinator.js';

function createDurableCoordinatorClient(stub: DurableObjectStub): CoordinatorClient {
  return {
    async selectTarget() {
      const res = await stub.fetch('https://coordinator.internal/internal/select');
      return res.json();
    },
    async reportSuccess(serverId: ServerId) {
      await stub.fetch('https://coordinator.internal/internal/success', {
        method: 'POST',
        body: JSON.stringify({ serverId })
      });
    },
    async reportFailure(serverId: ServerId, epoch: number, reason: string) {
      const res = await stub.fetch('https://coordinator.internal/internal/failure', {
        method: 'POST',
        body: JSON.stringify({ serverId, epoch, reason })
      });
      return res.json();
    }
  };
}

export async function handleGatewayRequest(
  request: Request,
  env: GatewayEnv,
  coordinatorOverride?: CoordinatorClient
): Promise<Response> {
  const config = parseGatewayConfig(env);
  const url = new URL(request.url);
  const corsHeaders = buildStrictCorsHeaders(request.headers.get('Origin'), config.allowedOrigins);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (url.pathname === '/gateway/health') {
    return Response.json(
      {
        status: 'ok',
        service: 'codepulse-api-gateway',
        configuredBackends: [config.serverAOrigin, config.serverBOrigin].filter(Boolean).length,
        rotationMode: config.rotationMode
      },
      { headers: corsHeaders }
    );
  }

  if (!config.serverAOrigin || !config.serverBOrigin) {
    return Response.json(
      { success: false, error: 'Gateway BACKEND_A_ORIGIN and BACKEND_B_ORIGIN must be configured.', code: 'GATEWAY_UNCONFIGURED' },
      { status: 503, headers: corsHeaders }
    );
  }

  const stub = env.ROUTING_COORDINATOR
    ? env.ROUTING_COORDINATOR.get(env.ROUTING_COORDINATOR.idFromName('global-coordinator'))
    : null;

  if (url.pathname.startsWith('/_ops/')) {
    if (!isOpsAuthorized(request, config)) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
    }
    if (!stub) {
      return Response.json({ success: false, error: 'Coordinator binding missing' }, { status: 503, headers: corsHeaders });
    }
    if (url.pathname === '/_ops/status' || url.pathname === '/_ops/servers' || url.pathname === '/_ops/rotation-history') {
      const res = await stub.fetch('https://coordinator.internal/internal/status');
      const data = await res.json();
      return Response.json({ success: true, data }, { headers: corsHeaders });
    }
    if (url.pathname === '/_ops/rotate' && request.method === 'POST') {
      const body = await request.text();
      const res = await stub.fetch('https://coordinator.internal/internal/rotate/manual', { method: 'POST', body });
      return Response.json({ success: res.ok, data: await res.json() }, { status: res.status, headers: corsHeaders });
    }
    if (url.pathname === '/_ops/maintenance' && request.method === 'POST') {
      const body = await request.text();
      const res = await stub.fetch('https://coordinator.internal/internal/maintenance', { method: 'POST', body });
      return Response.json({ success: res.ok, data: await res.json() }, { status: res.status, headers: corsHeaders });
    }
    if (url.pathname === '/_ops/rotation/pause' && request.method === 'POST') {
      const res = await stub.fetch('https://coordinator.internal/internal/rotation/pause', {
        method: 'POST',
        body: JSON.stringify({ paused: true })
      });
      return Response.json({ success: res.ok, data: await res.json() }, { status: res.status, headers: corsHeaders });
    }
    if (url.pathname === '/_ops/rotation/resume' && request.method === 'POST') {
      const res = await stub.fetch('https://coordinator.internal/internal/rotation/pause', {
        method: 'POST',
        body: JSON.stringify({ paused: false })
      });
      return Response.json({ success: res.ok, data: await res.json() }, { status: res.status, headers: corsHeaders });
    }
    if (url.pathname === '/_ops/capabilities') {
      const res = await stub.fetch('https://coordinator.internal/internal/capabilities');
      return Response.json({ success: res.ok, data: await res.json() }, { status: res.status, headers: corsHeaders });
    }
    return Response.json({ success: false, error: 'Unknown ops endpoint' }, { status: 404, headers: corsHeaders });
  }

  const client = coordinatorOverride || (stub ? createDurableCoordinatorClient(stub) : null);
  if (!client) {
    return Response.json({ success: false, error: 'Durable Object coordinator unavailable' }, { status: 503, headers: corsHeaders });
  }

  return proxyRequestWithFailover(request, config, corsHeaders, client);
}

export default {
  async fetch(request: Request, env: GatewayEnv): Promise<Response> {
    return handleGatewayRequest(request, env);
  },
  async scheduled(_event: ScheduledEvent, env: GatewayEnv): Promise<void> {
    if (!env.ROUTING_COORDINATOR) return;
    const stub = env.ROUTING_COORDINATOR.get(env.ROUTING_COORDINATOR.idFromName('global-coordinator'));
    await stub.fetch('https://coordinator.internal/internal/rotate/scheduled', { method: 'POST' });
  }
};
