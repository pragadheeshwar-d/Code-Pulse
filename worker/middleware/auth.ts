import { Context, Next } from 'hono';
import { jwtVerify, SignJWT } from 'jose';
import { AppEnv } from '../types';

export const DEFAULT_USER_ID = 'user_default';

export function getWorkerSecretBytes(c: Context<AppEnv>): Uint8Array {
  const raw = c.env.JWT_SECRET || c.env.BETTER_AUTH_SECRET || c.env.SESSION_SECRET;
  if (!raw) {
    if (c.env.NODE_ENV === 'production') {
      throw new Error('[Security Exception] Missing mandatory JWT_SECRET in Worker production environment.');
    }
    return new TextEncoder().encode('codepulse_dev_ephemeral_jwt_secret_min_32_chars_ok');
  }
  if (c.env.NODE_ENV === 'production' && raw.length < 32) {
    throw new Error('[Security Exception] JWT_SECRET must be at least 32 characters in production.');
  }
  return new TextEncoder().encode(raw);
}

function parseCookie(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  cookieHeader.split(';').forEach(pair => {
    const [k, v] = pair.trim().split('=');
    if (k && v) {
      try {
        cookies[k.trim()] = decodeURIComponent(v.trim());
      } catch {
        cookies[k.trim()] = v.trim();
      }
    }
  });
  return cookies;
}

export async function resolveAuthSession(c: Context<AppEnv>): Promise<{ userId: string; user?: any } | null> {
  const authHeader = c.req.header('Authorization');
  const cookieHeader = c.req.header('Cookie');
  const cookies = parseCookie(cookieHeader);

  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (cookies['better-auth.session_token']) {
    token = cookies['better-auth.session_token'];
  } else if (cookies['codepulse_session_token']) {
    token = cookies['codepulse_session_token'];
  } else if (cookies['token']) {
    token = cookies['token'];
  }

  const db = c.env.DB;

  // 1. If token is present, check D1 "session" table
  if (token && db) {
    try {
      const now = new Date().toISOString();
      const session = await db.prepare(
        'SELECT s.*, u.id as u_id, u.name as u_name, u.email as u_email, u.emailVerified as u_emailVerified, u.image as u_image ' +
        'FROM "session" s ' +
        'LEFT JOIN "user" u ON s.userId = u.id ' +
        'WHERE s.token = ? AND s.expiresAt > ?'
      ).bind(token, now).first<any>();

      if (session) {
        return {
          userId: session.userId,
          user: {
            userId: session.userId,
            email: session.u_email,
            name: session.u_name,
            emailVerified: Boolean(session.u_emailVerified)
          }
        };
      }
    } catch {
      // Session table lookup failed or table not yet migrated
    }

    // 2. Try JWT verification
    try {
      const secret = getWorkerSecretBytes(c);
      const decoded = await jwtVerify(token, secret);
      if (decoded.payload.userId) {
        return {
          userId: decoded.payload.userId as string,
          user: {
            userId: decoded.payload.userId as string,
            email: decoded.payload.email as string | undefined,
            name: decoded.payload.name as string | undefined,
            emailVerified: true
          }
        };
      }
    } catch {
      // Invalid JWT
    }
  }

  return null;
}

export const resolveAuth = async (c: Context<AppEnv>, next: Next) => {
  const auth = await resolveAuthSession(c);
  if (auth) {
    c.set('userId', auth.userId);
    c.set('user', auth.user || { userId: auth.userId });
    return next();
  }

  // Fallback to active default profile for backward compatibility & guest viewing
  c.set('userId', DEFAULT_USER_ID);
  c.set('user', { userId: DEFAULT_USER_ID, name: 'Developer' });
  await next();
};

export const requireAuth = async (c: Context<AppEnv>, next: Next) => {
  const auth = await resolveAuthSession(c);
  if (!auth) {
    return c.json({
      success: false,
      error: 'Authentication required. Please sign in.',
      code: 'UNAUTHENTICATED'
    }, 401);
  }

  if (auth.user && auth.user.emailVerified === false) {
    return c.json({
      success: false,
      error: 'Please verify your email before continuing.',
      code: 'EMAIL_NOT_VERIFIED'
    }, 403);
  }

  c.set('userId', auth.userId);
  c.set('user', auth.user || { userId: auth.userId });
  await next();
};

export const signToken = async (payload: { userId: string; email?: string; name?: string }, secret?: string): Promise<string> => {
  const secretKey = secret ? new TextEncoder().encode(secret) : new TextEncoder().encode('codepulse_dev_ephemeral_jwt_secret_min_32_chars_ok');
  const jwt = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secretKey);
    
  return jwt;
};
