import type { NextFunction, Request, Response } from 'express';
import { recordApplicationActivity } from '../db/postgres-fencing.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Records mutating API activity for observability.
 * Single-instance deployment relies on application-level auth/RBAC and
 * PostgreSQL transaction safety rather than distributed write-authority locks.
 */
export async function writeAdmissionMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!READ_METHODS.has(req.method) && req.path !== '/health' && req.path !== '/api/health') {
    recordApplicationActivity();
  }
  next();
}
