import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.js';
import { requireWriteAuthorityIfConfigured } from '../db/ownership.js';
import { validateExternalOwnershipAuthority } from '../db/ownership-authority.js';
import { isActiveActiveMode, isPrimaryWriteEnabled, recordApplicationActivity } from '../db/postgres-fencing.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function writeAdmissionMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (READ_METHODS.has(req.method) || req.path === '/health' || req.path === '/api/health') {
    next();
    return;
  }

  recordApplicationActivity();

  if (process.env.NODE_ROLE === 'standby') {
    res.status(503).json({ success: false, error: 'Standby node is read-only.', code: 'STANDBY_READ_ONLY' });
    return;
  }

  if (isActiveActiveMode()) {
    next();
    return;
  }

  try {
    if (process.env.OWNERSHIP_AUTHORITY_URL) {
      await validateExternalOwnershipAuthority();
    }
    const isSqliteTestFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    const isPostgres =
      process.env.DB_DIALECT === 'postgres' ||
      /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL || '');
    if (!isSqliteTestFixture && isPostgres) {
      if (!isPrimaryWriteEnabled()) {
        throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
      }
    } else {
      requireWriteAuthorityIfConfigured(getDb());
    }
    next();
  } catch (error: any) {
    const msg = error?.message;
    const code =
      msg === 'FENCED_WRITE_REJECTED'
        ? 'FENCED_WRITE_REJECTED'
        : msg === 'WRITE_AUTHORITY_UNCERTAIN'
          ? 'WRITE_AUTHORITY_UNCERTAIN'
          : 'WRITE_AUTHORITY_UNAVAILABLE';
    res.status(503).json({ success: false, error: 'Write authority is unavailable.', code });
  }
}
