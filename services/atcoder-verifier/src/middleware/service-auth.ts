import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';

const REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const seenRequestIds = new Map<string, number>();

function pruneSeenRequests(now: number): void {
  if (seenRequestIds.size < 1000) return;
  for (const [id, exp] of seenRequestIds.entries()) {
    if (exp <= now) seenRequestIds.delete(id);
  }
}

export function clearReplayCache(): void {
  seenRequestIds.clear();
}

export function requireServiceAuth(serviceSecret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret = (req.headers['x-service-secret'] as string) || bearer;

    if (!headerSecret) {
      res.status(401).json({ success: false, error: 'Missing service authentication credentials.' });
      return;
    }

    const providedBuf = Buffer.from(headerSecret);
    const expectedBuf = Buffer.from(serviceSecret);
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      res.status(403).json({ success: false, error: 'Invalid service authentication credentials.' });
      return;
    }

    // Replay & timestamp skew protection when requestId/timestamp are provided
    const rawTs = req.body?.timestamp;
    const reqId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
    const now = Date.now();

    if (rawTs !== undefined) {
      const tsMs = typeof rawTs === 'number' ? rawTs : new Date(String(rawTs)).getTime();
      if (!Number.isFinite(tsMs) || Math.abs(now - tsMs) > REPLAY_WINDOW_MS) {
        res.status(401).json({ success: false, error: 'Request timestamp outside allowed replay window.' });
        return;
      }
    }

    if (reqId) {
      pruneSeenRequests(now);
      const existingExp = seenRequestIds.get(reqId);
      if (existingExp && existingExp > now) {
        res.status(409).json({ success: false, error: 'Duplicate requestId rejected (replay protection).' });
        return;
      }
      seenRequestIds.set(reqId, now + REPLAY_WINDOW_MS);
    }

    next();
  };
}
