import type { GatewayConfig } from './types.js';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade'
]);

const SPOOFED_INTERNAL_HEADERS = new Set([
  'x-gateway-origin-signature',
  'x-gateway-timestamp',
  'x-gateway-request-id',
  'x-gateway-node-id',
  'x-gateway-routing-epoch'
]);

export function buildStrictCorsHeaders(origin: string | null, allowedOrigins: string[]): Headers {
  const headers = new Headers();
  if (origin && allowedOrigins.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Credentials', 'true');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Request-Id, X-Idempotency-Key, Cookie'
  );
  headers.set('Access-Control-Expose-Headers', 'Set-Cookie, X-Request-Id, X-Gateway-Backend, X-Routing-Epoch');
  return headers;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isOpsAuthorized(request: Request, config: GatewayConfig): boolean {
  if (!config.opsAuthSecret) return false;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  const token = header.slice(7).trim();
  return constantTimeEqual(token, config.opsAuthSecret);
}

export async function signGatewayHeaders(
  method: string,
  pathWithQuery: string,
  requestId: string,
  timestamp: string,
  secret: string
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = `${method.toUpperCase()}\n${pathWithQuery}\n${timestamp}\n${requestId}`;
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function sanitizeForwardHeaders(incoming: Headers): Headers {
  const out = new Headers();
  incoming.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || SPOOFED_INTERNAL_HEADERS.has(lower) || lower === 'host') {
      return;
    }
    out.append(key, value);
  });
  return out;
}
