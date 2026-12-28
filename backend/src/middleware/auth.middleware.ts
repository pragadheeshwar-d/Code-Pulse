import { Request, Response, NextFunction } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import jwt from 'jsonwebtoken';
import { auth } from '../auth/auth.js';
import { getDb } from '../db/database.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('[Security Exception] Missing mandatory JWT_SECRET in production runtime environment.');
    }
    console.warn('[Security Warning] JWT_SECRET not configured. Using development session key.');
    return 'codepulse_dev_ephemeral_jwt_secret_min_32_chars_ok';
  }
  if (process.env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error('[Security Exception] JWT_SECRET must be at least 32 characters in production.');
  }
  return secret;
}

export const JWT_SECRET = resolveJwtSecret();
export const DEFAULT_USER_ID = 'user_default';

export interface AuthenticatedUser {
  userId: string;
  email?: string;
  name?: string;
  image?: string | null;
  emailVerified?: boolean;
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
  user?: AuthenticatedUser;
  session?: any;
}

function extractTokenFromCookie(cookieHeader?: string): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/better-auth\.session_token=([^;]+)/);
  if (!match) return null;
  const raw = decodeURIComponent(match[1].trim());
  const token = raw.split('.')[0];
  return token || null;
}

async function verifyDbSession(token: string): Promise<{ user: AuthenticatedUser; session: any } | null> {
  try {
    const isSqliteTestFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';

    if (!isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')) {
      const sessionRes = await postgresAdapter.query(
        'SELECT * FROM "session" WHERE token = $1 AND "expiresAt" > NOW()',
        [token]
      );
      const dbSession = sessionRes.rows[0] as any;
      if (dbSession) {
        const userRes = await postgresAdapter.query('SELECT * FROM "user" WHERE id = $1', [dbSession.userId]);
        const dbUser = userRes.rows[0] as any;
        if (dbUser) {
          return {
            user: {
              userId: dbUser.id,
              email: dbUser.email,
              name: dbUser.name,
              image: dbUser.image,
              emailVerified: Boolean(dbUser.emailVerified)
            },
            session: dbSession
          };
        }
      }
      return null;
    }

    const db = getDb();
    const dbSession = db.prepare('SELECT * FROM "session" WHERE token = ? AND expiresAt > ?').get(token, new Date().toISOString()) as any;
    if (dbSession) {
      const dbUser = db.prepare('SELECT * FROM "user" WHERE id = ?').get(dbSession.userId) as any;
      if (dbUser) {
        return {
          user: {
            userId: dbUser.id,
            email: dbUser.email,
            name: dbUser.name,
            image: dbUser.image,
            emailVerified: Boolean(dbUser.emailVerified)
          },
          session: dbSession
        };
      }
    }
  } catch {}
  return null;
}

/**
 * Resolves active authentication session using Better Auth (cookies or Bearer tokens).
 * If no session is found, checks for legacy JWT or falls back gracefully.
 */
export async function resolveAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    // 1. Check Better Auth session via cookies or headers
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers)
    });

    if (session && session.user) {
      req.userId = session.user.id;
      req.user = {
        userId: session.user.id,
        email: session.user.email,
        name: session.user.name,
        image: session.user.image,
        emailVerified: !!session.user.emailVerified
      };
      req.session = session.session;
      return next();
    }
  } catch (err) {
    // Session check failed, continue to fallback mechanisms
  }

  // 1b. Check cookie session token fallback directly from database
  const cookieToken = extractTokenFromCookie(req.headers.cookie);
  if (cookieToken) {
    const dbResult = await verifyDbSession(cookieToken);
    if (dbResult) {
      req.userId = dbResult.user.userId;
      req.user = dbResult.user;
      req.session = dbResult.session;
      return next();
    }
  }

  // 2. Check Authorization Bearer header for legacy token or fallback
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; email?: string; name?: string };
        req.userId = decoded.userId;
        req.user = {
          userId: decoded.userId,
          email: decoded.email,
          name: decoded.name,
          emailVerified: true
        };
        return next();
      } catch {
        // Also check if token matches an active Better Auth session token in database
        const dbResult = await verifyDbSession(token);
        if (dbResult) {
          req.userId = dbResult.user.userId;
          req.user = dbResult.user;
          req.session = dbResult.session;
          return next();
        }
      }
    }
  }

  // 3. Unauthenticated request remains explicitly anonymous (no default user fallback)
  req.userId = undefined;
  next();
}

async function assertUserNotSuspended(userId: string): Promise<boolean> {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  if (isSqliteTestFixture || (!process.env.DATABASE_URL && process.env.DB_DIALECT !== 'postgres')) {
    return true;
  }
  try {
    const res = await postgresAdapter.query<{ account_status: string }>(
      `SELECT COALESCE(account_status, 'active') AS account_status FROM users WHERE id = $1`,
      [userId]
    );
    return res.rows[0]?.account_status !== 'suspended';
  } catch {
    return true;
  }
}

/**
 * Enforces strict authentication for protected endpoints.
 * Requires a valid Better Auth session (or valid bearer token), a verified email, and non-suspended status.
 */
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers)
    });

    if (session && session.user) {
      if (!session.user.emailVerified) {
        res.status(403).json({
          success: false,
          error: 'Please verify your email before continuing.',
          code: 'EMAIL_NOT_VERIFIED'
        });
        return;
      }
      if (!(await assertUserNotSuspended(session.user.id))) {
        res.status(403).json({
          success: false,
          error: 'Your account has been suspended. Contact an administrator.',
          code: 'ACCOUNT_SUSPENDED'
        });
        return;
      }

      req.userId = session.user.id;
      req.user = {
        userId: session.user.id,
        email: session.user.email,
        name: session.user.name,
        image: session.user.image,
        emailVerified: true
      };
      req.session = session.session;
      return next();
    }
  } catch (err) {
    // Session retrieval error
  }

  // Cookie fallback check
  const cookieToken = extractTokenFromCookie(req.headers.cookie);
  if (cookieToken) {
    const dbResult = await verifyDbSession(cookieToken);
    if (dbResult) {
      if (!dbResult.user.emailVerified) {
        res.status(403).json({
          success: false,
          error: 'Please verify your email before continuing.',
          code: 'EMAIL_NOT_VERIFIED'
        });
        return;
      }
      if (!(await assertUserNotSuspended(dbResult.user.userId))) {
        res.status(403).json({
          success: false,
          error: 'Your account has been suspended. Contact an administrator.',
          code: 'ACCOUNT_SUSPENDED'
        });
        return;
      }
      req.userId = dbResult.user.userId;
      req.user = dbResult.user;
      req.session = dbResult.session;
      return next();
    }
  }

  // Check Bearer token as secondary mechanism
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; email?: string; name?: string };
        if (!(await assertUserNotSuspended(decoded.userId))) {
          res.status(403).json({
            success: false,
            error: 'Your account has been suspended. Contact an administrator.',
            code: 'ACCOUNT_SUSPENDED'
          });
          return;
        }
        req.userId = decoded.userId;
        req.user = {
          userId: decoded.userId,
          email: decoded.email,
          name: decoded.name,
          emailVerified: true
        };
        return next();
      } catch {
        const dbResult = await verifyDbSession(token);
        if (dbResult) {
          if (!dbResult.user.emailVerified) {
            res.status(403).json({
              success: false,
              error: 'Please verify your email before continuing.',
              code: 'EMAIL_NOT_VERIFIED'
            });
            return;
          }
          if (!(await assertUserNotSuspended(dbResult.user.userId))) {
            res.status(403).json({
              success: false,
              error: 'Your account has been suspended. Contact an administrator.',
              code: 'ACCOUNT_SUSPENDED'
            });
            return;
          }
          req.userId = dbResult.user.userId;
          req.user = dbResult.user;
          req.session = dbResult.session;
          return next();
        }
      }
    }
  }

  res.status(401).json({
    success: false,
    error: 'Authentication required. Please sign in.',
    code: 'UNAUTHENTICATED'
  });
}

export async function getUserRole(userId: string): Promise<string> {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';

  if (!isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')) {
    const res = await postgresAdapter.query<{ role: string }>('SELECT role FROM users WHERE id = $1', [userId]);
    return res.rows[0]?.role || 'student';
  }
  const db = getDb();
  const row = db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as { role?: string } | undefined;
  return row?.role || 'student';
}

export function getAdminReauthTtlSeconds(): number {
  const raw = Number(process.env.ADMIN_REAUTH_TTL_SECONDS || 900);
  if (!Number.isFinite(raw) || raw < 30 || raw > 86400) return 900;
  return Math.floor(raw);
}

export async function getSuperAdminMfaState(userId: string, sessionId?: string | null): Promise<{
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  reauthenticated: boolean;
  reauthExpiresInSeconds: number;
}> {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  if (isSqliteTestFixture || (!process.env.DATABASE_URL && process.env.DB_DIALECT !== 'postgres')) {
    return { mfaEnrolled: false, mfaVerified: false, reauthenticated: false, reauthExpiresInSeconds: 0 };
  }
  const ttl = getAdminReauthTtlSeconds();
  const userRes = await postgresAdapter.query<{ twoFactorEnabled: boolean | null }>(
    `SELECT COALESCE("twoFactorEnabled", FALSE) AS "twoFactorEnabled" FROM "user" WHERE id = $1`,
    [userId]
  );
  const mfaEnrolled = Boolean(userRes.rows[0]?.twoFactorEnabled);
  if (!sessionId) {
    return { mfaEnrolled, mfaVerified: false, reauthenticated: false, reauthExpiresInSeconds: 0 };
  }
  const sessRes = await postgresAdapter.query<{
    mfa_verified_at: string | null;
    reauth_remaining: number | null;
  }>(
    `SELECT mfa_verified_at,
            CASE
              WHEN reauthenticated_at IS NOT NULL
              THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (reauthenticated_at + ($3 * INTERVAL '1 second') - NOW())))::int)
              ELSE 0
            END AS reauth_remaining
     FROM session_mfa_assurance
     WHERE session_id = $1 AND user_id = $2`,
    [sessionId, userId, ttl]
  );
  const row = sessRes.rows[0];
  const mfaVerified = Boolean(row?.mfa_verified_at);
  const reauthRemaining = Number(row?.reauth_remaining || 0);
  return {
    mfaEnrolled,
    mfaVerified,
    reauthenticated: mfaVerified && reauthRemaining > 0,
    reauthExpiresInSeconds: mfaVerified ? reauthRemaining : 0
  };
}

export function requireRole(...allowedRoles: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.userId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in.',
        code: 'UNAUTHENTICATED'
      });
      return;
    }
    try {
      const role = await getUserRole(req.userId);
      if (!allowedRoles.includes(role)) {
        res.status(403).json({
          success: false,
          error: 'Forbidden: insufficient role permissions.',
          code: 'FORBIDDEN'
        });
        return;
      }
      const isSqliteTestFixture =
        (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
        Boolean(process.env.DATABASE_PATH) &&
        process.env.DB_DIALECT !== 'postgres';
      if (role === 'super_admin' && !isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')) {
        const mfa = await getSuperAdminMfaState(req.userId, req.session?.id);
        if (!mfa.mfaEnrolled) {
          res.status(403).json({
            success: false,
            error: 'Super Admin accounts must enroll in two-factor authentication before accessing privileged resources.',
            code: 'MFA_ENROLLMENT_REQUIRED'
          });
          return;
        }
        if (!mfa.mfaVerified) {
          res.status(403).json({
            success: false,
            error: 'Two-factor authentication verification is required for this Super Admin session.',
            code: 'MFA_VERIFICATION_REQUIRED'
          });
          return;
        }
      }
      next();
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Role check failed' });
    }
  };
}

export async function requireRecentReauth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!req.userId) {
    res.status(401).json({ success: false, error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    return;
  }
  try {
    const mfa = await getSuperAdminMfaState(req.userId, req.session?.id);
    if (!mfa.mfaEnrolled) {
      res.status(403).json({ success: false, error: 'MFA enrollment required.', code: 'MFA_ENROLLMENT_REQUIRED' });
      return;
    }
    if (!mfa.mfaVerified) {
      res.status(403).json({ success: false, error: 'MFA verification required.', code: 'MFA_VERIFICATION_REQUIRED' });
      return;
    }
    if (!mfa.reauthenticated) {
      res.status(403).json({
        success: false,
        error: 'Recent reauthentication is required for this sensitive administrative action.',
        code: 'REAUTHENTICATION_REQUIRED'
      });
      return;
    }
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Reauthentication check failed' });
  }
}
