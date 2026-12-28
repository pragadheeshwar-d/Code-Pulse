import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

let draining = false;

export function isServerDraining(): boolean {
  return draining;
}

export function setServerDraining(value: boolean): void {
  draining = value;
}

export function verifyGatewayOrigin(req: Request, res: Response, next: NextFunction): void {
  const secret = process.env.GATEWAY_ORIGIN_SECRET;
  if (!secret) {
    next();
    return;
  }

  // Health probes may come directly from platform monitors
  if (req.path === '/health' || req.path === '/health/live' || req.path === '/health/ready' || req.path === '/health/database' || req.path === '/api/health') {
    next();
    return;
  }

  const ts = req.headers['x-gateway-timestamp'] as string | undefined;
  const reqId = req.headers['x-gateway-request-id'] as string | undefined;
  const sig = req.headers['x-gateway-origin-signature'] as string | undefined;

  if (!ts || !reqId || !sig) {
    res.status(403).json({ success: false, error: 'Direct origin access forbidden', code: 'ORIGIN_SIGNATURE_REQUIRED' });
    return;
  }

  const tsMs = Number(ts);
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
    res.status(403).json({ success: false, error: 'Gateway signature expired', code: 'ORIGIN_SIGNATURE_EXPIRED' });
    return;
  }

  const payload = `${req.method.toUpperCase()}\n${req.originalUrl}\n${ts}\n${reqId}`;
  const expected = createHmac('sha256', secret).update(payload).digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    res.status(403).json({ success: false, error: 'Invalid gateway origin signature', code: 'ORIGIN_SIGNATURE_INVALID' });
    return;
  }

  next();
}
