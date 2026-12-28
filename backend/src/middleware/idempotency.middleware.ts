import { createHash, randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import type { AuthenticatedRequest } from './auth.middleware.js';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function computeRequestHash(req: Request): string {
  const bodyStr = req.body ? JSON.stringify(req.body) : '';
  return createHash('sha256').update(`${req.method}:${req.originalUrl}:${bodyStr}`).digest('hex');
}

export async function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!MUTATION_METHODS.has(req.method.toUpperCase()) || !isPostgresEnabled()) {
    next();
    return;
  }

  const key = (req.headers['x-idempotency-key'] as string | undefined)?.trim();
  if (!key) {
    next();
    return;
  }

  const userId = (req as AuthenticatedRequest).userId || 'anonymous';
  const method = req.method.toUpperCase();
  const reqPath = req.path;
  const requestHash = computeRequestHash(req);

  try {
    const existing = await postgresAdapter.query<{
      request_hash: string;
      status_code: number;
      response_body: string;
    }>(
      `SELECT request_hash, status_code, response_body
       FROM request_idempotency
       WHERE user_id = $1 AND method = $2 AND path = $3 AND idempotency_key = $4 AND expires_at > NOW()`,
      [userId, method, reqPath, key]
    );

    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (row.request_hash !== requestHash) {
        res.status(409).json({
          success: false,
          error: 'Idempotency key already used with a different request payload',
          code: 'IDEMPOTENCY_PAYLOAD_MISMATCH'
        });
        return;
      }
      res.setHeader('X-Idempotency-Replayed', 'true');
      res.status(row.status_code).type('application/json').send(row.response_body);
      return;
    }

    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode < 500) {
        const bodyText = JSON.stringify(body);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        void postgresAdapter
          .query(
            `INSERT INTO request_idempotency (id, user_id, method, path, idempotency_key, request_hash, status_code, response_body, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT (user_id, method, path, idempotency_key) DO NOTHING`,
            [randomUUID(), userId, method, reqPath, key, requestHash, res.statusCode, bodyText, expiresAt]
          )
          .catch(() => {});
      }
      return origJson(body);
    }) as Response['json'];

    next();
  } catch {
    next();
  }
}
