const REDACTED = new Set(['authorization', 'cookie', 'set-cookie', 'password', 'token', 'secret']);

export function logGatewayEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    safe[k] = REDACTED.has(k.toLowerCase()) ? '[REDACTED]' : v;
  }
  const line = JSON.stringify({ ts: new Date().toISOString(), service: 'codepulse-gateway', level, event, ...safe });
  if (level === 'error') console.error(line);
  else console.log(line);
}
