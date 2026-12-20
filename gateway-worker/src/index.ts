export interface GatewayEnv {
  BACKEND_ORIGINS?: string;
  ALLOWED_ORIGINS?: string;
  GATEWAY_SHARED_SECRET?: string;
  UNHEALTHY_TTL_SECONDS?: string;
  REQUEST_TIMEOUT_MS?: string;
}

const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function parseOrigins(raw?: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'))) {
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
      }
    } catch {
      // ignore invalid URL
    }
  }
  return out;
}

export function shuffleOrigins(origins: string[]): string[] {
  const arr = [...origins];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildCorsHeaders(origin: string | null, allowedRaw?: string): Headers {
  const headers = new Headers();
  const allowed = (allowedRaw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origin && (allowed.includes('*') || allowed.includes(origin))) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Credentials', 'true');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Request-Id, X-Idempotency-Key, Cookie');
  headers.set('Access-Control-Expose-Headers', 'Set-Cookie, X-Request-Id, X-Gateway-Backend');
  return headers;
}

async function isOriginMarkedUnhealthy(origin: string): Promise<boolean> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return false;
    const hit = await cache.match(new Request(`https://gateway-health.internal/${encodeURIComponent(origin)}`));
    return Boolean(hit);
  } catch {
    return false;
  }
}

async function markOriginUnhealthy(origin: string, ttlSeconds: number): Promise<void> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    await cache.put(
      new Request(`https://gateway-health.internal/${encodeURIComponent(origin)}`),
      new Response('unhealthy', {
        headers: { 'Cache-Control': `public, max-age=${Math.max(5, ttlSeconds)}` }
      })
    );
  } catch {
    // ignore cache write failure
  }
}

export async function handleGatewayRequest(request: Request, env: GatewayEnv): Promise<Response> {
  const url = new URL(request.url);
  const reqOrigin = request.headers.get('Origin');
  const corsHeaders = buildCorsHeaders(reqOrigin, env.ALLOWED_ORIGINS);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (url.pathname === '/gateway/health') {
    const origins = parseOrigins(env.BACKEND_ORIGINS);
    return new Response(
      JSON.stringify({ status: 'ok', service: 'codepulse-api-gateway', configuredBackends: origins.length }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(corsHeaders) } }
    );
  }

  const origins = parseOrigins(env.BACKEND_ORIGINS);
  if (origins.length === 0) {
    return new Response(
      JSON.stringify({ success: false, error: 'Gateway BACKEND_ORIGINS not configured.', code: 'GATEWAY_UNCONFIGURED' }),
      { status: 503, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(corsHeaders) } }
    );
  }

  const unhealthyFlags = await Promise.all(origins.map((o) => isOriginMarkedUnhealthy(o)));
  const healthy = origins.filter((_, idx) => !unhealthyFlags[idx]);
  const candidates = healthy.length > 0 ? shuffleOrigins(healthy) : shuffleOrigins(origins);

  const isIdempotent = IDEMPOTENT_METHODS.has(request.method.toUpperCase());
  const maxAttempts = isIdempotent ? candidates.length : 1;
  const timeoutMs = Math.max(3000, Number(env.REQUEST_TIMEOUT_MS || 25000));
  const unhealthyTtl = Math.max(5, Number(env.UNHEALTHY_TTL_SECONDS || 30));
  const requestId = request.headers.get('X-Request-Id') || crypto.randomUUID();

  let bodyBuffer: ArrayBuffer | null = null;
  if (request.body && request.method !== 'GET' && request.method !== 'HEAD') {
    bodyBuffer = await request.arrayBuffer();
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const targetOrigin = candidates[attempt];
    const targetUrl = `${targetOrigin}${url.pathname}${url.search}`;
    const fwdHeaders = new Headers(request.headers);
    fwdHeaders.set('X-Request-Id', requestId);
    fwdHeaders.set('X-Forwarded-Host', url.host);
    if (env.GATEWAY_SHARED_SECRET) {
      fwdHeaders.set('X-Gateway-Secret', env.GATEWAY_SHARED_SECRET);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const upstream = await fetch(targetUrl, {
        method: request.method,
        headers: fwdHeaders,
        body: bodyBuffer ? bodyBuffer.slice(0) : undefined,
        redirect: 'manual',
        signal: controller.signal
      });
      clearTimeout(timer);

      if (upstream.status >= 502 && upstream.status <= 504) {
        await markOriginUnhealthy(targetOrigin, unhealthyTtl);
        if (attempt + 1 < maxAttempts) continue;
      }

      const respHeaders = new Headers(upstream.headers);
      for (const [k, v] of corsHeaders.entries()) {
        respHeaders.set(k, v);
      }
      respHeaders.set('X-Request-Id', requestId);
      respHeaders.set('X-Gateway-Backend', targetOrigin);

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: respHeaders
      });
    } catch {
      clearTimeout(timer);
      await markOriginUnhealthy(targetOrigin, unhealthyTtl);
    }
  }

  return new Response(
    JSON.stringify({
      success: false,
      error: 'All backend servers are temporarily unavailable.',
      code: 'GATEWAY_ALL_BACKENDS_UNAVAILABLE',
      requestId
    }),
    {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...Object.fromEntries(corsHeaders) }
    }
  );
}

export default {
  fetch: handleGatewayRequest
};
