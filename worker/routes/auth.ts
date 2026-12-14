import { Hono, Context } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { signToken, requireAuth, resolveAuthSession } from '../middleware/auth';
import { sendWorkerVerificationEmail, sendWorkerPasswordResetEmail } from '../services/email';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

function parseCookie(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  cookieHeader.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      try {
        cookies[k] = decodeURIComponent(v);
      } catch {
        cookies[k] = v;
      }
    }
  });
  return cookies;
}

function getRequestOrigin(c: Context<AppEnv>): string {
  try {
    return new URL(c.req.url).origin;
  } catch {
    return (c.env.BETTER_AUTH_URL || c.env.FRONTEND_URL || 'http://localhost:8787').replace(/\/$/, '');
  }
}

function buildSessionCookie(token: string, isSecure: boolean, maxAgeSeconds = 604800): string {
  return `better-auth.session_token=${token}; Path=/; HttpOnly; SameSite=Lax;${isSecure ? ' Secure;' : ''} Max-Age=${maxAgeSeconds}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generatePkce(): Promise<{ codeVerifier: string; codeChallenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const codeVerifier = toBase64Url(bytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(new Uint8Array(digest));
  return { codeVerifier, codeChallenge };
}

function sanitizeRedirectUrl(rawUrl: string | undefined, origin: string): string {
  if (!rawUrl) return `${origin}/`;
  if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return `${origin}${rawUrl}`;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin === origin) {
      return parsed.toString();
    }
  } catch {}
  return `${origin}/`;
}

const RegisterSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6),
  headline: z.string().max(200).optional()
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

// ==========================================
// 1. Better Auth Client Endpoints
// ==========================================

app.post('/sign-in/email', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { email, password } = body;
  if (!email || !password) {
    return c.json({ message: 'Email and password are required', code: 'BAD_REQUEST' }, 400);
  }

  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();

  let user = await db.prepare(
    'SELECT u.id, u.name, u.email, u.emailVerified, u.image, a.password as account_password, usr.password_hash ' +
    'FROM "user" u ' +
    'LEFT JOIN "account" a ON u.id = a.userId AND a.providerId = \'credential\' ' +
    'LEFT JOIN users usr ON u.id = usr.id ' +
    'WHERE u.email = ?'
  ).bind(cleanEmail).first<any>();

  if (!user) {
    const legacy = await db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').bind(cleanEmail).first<any>();
    if (legacy) {
      user = {
        id: legacy.id,
        name: legacy.name,
        email: legacy.email,
        emailVerified: 1,
        password_hash: legacy.password_hash
      };
    }
  }

  if (!user) {
    return c.json({ message: 'Invalid email or password', code: 'INVALID_EMAIL_OR_PASSWORD' }, 401);
  }

  const hash = user.account_password || user.password_hash;
  if (!hash) {
    return c.json({ message: 'This account uses Google Sign-In. Please continue with Google.', code: 'INVALID_EMAIL_OR_PASSWORD' }, 400);
  }

  const isValid = await bcrypt.compare(password, hash);
  if (!isValid) {
    return c.json({ message: 'Invalid email or password', code: 'INVALID_EMAIL_OR_PASSWORD' }, 401);
  }

  if (user.emailVerified === 0 || user.emailVerified === false) {
    return c.json({ message: "Your email isn't verified yet.", code: 'EMAIL_NOT_VERIFIED' }, 403);
  }

  const token = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const sessionId = crypto.randomUUID();

  await db.prepare(
    'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(sessionId, expiresAt, token, now.toISOString(), now.toISOString(), user.id).run();

  const isSecure = getRequestOrigin(c).startsWith('https://');
  c.header('Set-Cookie', buildSessionCookie(token, isSecure));

  return c.json({
    redirect: false,
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      image: user.image || null
    }
  });
});

app.post('/sign-up/email', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, email, password, callbackURL } = body;
  if (!name || !email || !password || String(password).length < 6) {
    return c.json({ message: 'Name, email and password (minimum 6 characters) are required.', code: 'VALIDATION_ERROR' }, 400);
  }

  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  const cleanName = String(name).trim();

  const existing = await db.prepare('SELECT id FROM "user" WHERE email = ?').bind(cleanEmail).first();
  if (existing) {
    return c.json({ message: 'An account with this email already exists. Please sign in instead.', code: 'USER_ALREADY_EXISTS' }, 422);
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash(password, 10);
  const accountId = crypto.randomUUID();
  const verificationToken = crypto.randomUUID();
  const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await db.batch([
    db.prepare('INSERT INTO "user" (id, name, email, "emailVerified", createdAt, updatedAt) VALUES (?, ?, ?, 0, ?, ?)').bind(userId, cleanName, cleanEmail, now, now),
    db.prepare('INSERT OR IGNORE INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(userId, cleanName, cleanEmail, passwordHash, now, now),
    db.prepare('INSERT INTO "account" (id, accountId, providerId, userId, password, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(accountId, cleanEmail, 'credential', userId, passwordHash, now, now),
    db.prepare('INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), cleanEmail, verificationToken, verifyExpires, now, now),
    db.prepare('INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(`set_${userId}`, userId, '12h', 'dark', 1, now)
  ]);

  const origin = getRequestOrigin(c);
  const targetCallback = callbackURL ? sanitizeRedirectUrl(callbackURL, origin) : `${origin}/verify-email?status=verified`;
  const verifyLink = `${origin}/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}&callbackURL=${encodeURIComponent(targetCallback)}`;

  await sendWorkerVerificationEmail({
    apiKey: c.env.BREVO_API_KEY,
    from: c.env.BREVO_FROM_EMAIL,
    fromName: c.env.BREVO_FROM_NAME,
    email: cleanEmail,
    name: cleanName,
    url: verifyLink
  });

  return c.json({
    token: null,
    user: {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      emailVerified: false,
      image: null
    }
  });
});

app.get('/verify-email', async (c) => {
  const token = c.req.query('token');
  const origin = getRequestOrigin(c);
  const callbackURL = sanitizeRedirectUrl(c.req.query('callbackURL') || '/verify-email?status=verified', origin);

  if (!token) {
    return c.redirect(`${origin}/verify-email?status=error&error=${encodeURIComponent('Verification token required')}`);
  }

  const db = c.env.DB;
  const now = new Date().toISOString();
  const record = await db.prepare('SELECT * FROM "verification" WHERE value = ? AND expiresAt > ?').bind(token, now).first<any>();
  if (!record) {
    return c.redirect(`${origin}/verify-email?status=error&error=${encodeURIComponent('Invalid or expired verification token')}`);
  }

  await db.batch([
    db.prepare('UPDATE "user" SET "emailVerified" = 1, updatedAt = ? WHERE email = ?').bind(now, record.identifier),
    db.prepare('DELETE FROM "verification" WHERE id = ?').bind(record.id)
  ]);

  // Auto sign-in after verification
  const verifiedUser = await db.prepare('SELECT id FROM "user" WHERE email = ?').bind(record.identifier).first<{ id: string }>();
  if (verifiedUser) {
    const sessionToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.prepare(
      'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), expiresAt, sessionToken, now, now, verifiedUser.id).run();

    const isSecure = origin.startsWith('https://');
    c.header('Set-Cookie', buildSessionCookie(sessionToken, isSecure));
  }

  return c.redirect(callbackURL);
});

app.post('/sign-in/social', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const provider = String(body.provider || '').toLowerCase();

  if (provider !== 'google') {
    return c.json({ message: `Unsupported social provider: ${provider}`, code: 'PROVIDER_NOT_FOUND' }, 400);
  }

  const clientId = c.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return c.json({
      message: 'Google OAuth is not configured on this Worker deployment (missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET).',
      code: 'OAUTH_NOT_CONFIGURED'
    }, 400);
  }

  const origin = getRequestOrigin(c);
  const callbackURL = sanitizeRedirectUrl(body.callbackURL, origin);
  const errorCallbackURL = sanitizeRedirectUrl(body.errorCallbackURL, origin);

  const state = crypto.randomUUID();
  const { codeVerifier, codeChallenge } = await generatePkce();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    crypto.randomUUID(),
    `oauth_google_${state}`,
    JSON.stringify({ callbackURL, errorCallbackURL, codeVerifier }),
    expiresAt,
    now,
    now
  ).run();

  const redirectUri = `${origin}/api/auth/callback/google`;
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'select_account'
  });

  return c.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirect: true
  });
});

app.get('/callback/google', async (c) => {
  const origin = getRequestOrigin(c);
  const code = c.req.query('code');
  const state = c.req.query('state');
  const oauthError = c.req.query('error');

  if (oauthError || !code || !state) {
    const errMsg = oauthError || 'Missing authorization code or state from Google';
    return c.redirect(`${origin}/?auth_error=${encodeURIComponent(errMsg)}`);
  }

  const db = c.env.DB;
  const now = new Date().toISOString();
  const stateKey = `oauth_google_${state}`;

  const verificationRecord = await db.prepare(
    'SELECT * FROM "verification" WHERE identifier = ? AND expiresAt > ?'
  ).bind(stateKey, now).first<any>();

  if (!verificationRecord) {
    return c.redirect(`${origin}/?auth_error=${encodeURIComponent('Invalid or expired Google login session. Please try again.')}`);
  }

  await db.prepare('DELETE FROM "verification" WHERE id = ?').bind(verificationRecord.id).run();

  let statePayload: { callbackURL?: string; errorCallbackURL?: string; codeVerifier?: string } = {};
  try {
    statePayload = JSON.parse(verificationRecord.value);
  } catch {}

  const successRedirect = sanitizeRedirectUrl(statePayload.callbackURL, origin);
  const errorRedirect = sanitizeRedirectUrl(statePayload.errorCallbackURL, origin);

  const clientId = c.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return c.redirect(`${errorRedirect}?auth_error=${encodeURIComponent('Google OAuth secrets missing')}`);
  }

  try {
    const redirectUri = `${origin}/api/auth/callback/google`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        ...(statePayload.codeVerifier ? { code_verifier: statePayload.codeVerifier } : {})
      }).toString()
    });

    const tokenData: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error('[Google OAuth Token Error]:', tokenData);
      return c.redirect(`${origin}/?auth_error=${encodeURIComponent(tokenData.error_description || 'Google token exchange failed')}`);
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });

    const profile: any = await userInfoRes.json().catch(() => ({}));
    if (!userInfoRes.ok || !profile.email) {
      console.error('[Google UserInfo Error]:', profile);
      return c.redirect(`${origin}/?auth_error=${encodeURIComponent('Could not read Google account email')}`);
    }

    const cleanEmail = String(profile.email).toLowerCase().trim();
    const displayName = String(profile.name || cleanEmail.split('@')[0]).trim();
    const picture = profile.picture ? String(profile.picture) : null;
    const googleSub = String(profile.sub || cleanEmail);

    let existingUser = await db.prepare('SELECT id, name, image FROM "user" WHERE email = ?').bind(cleanEmail).first<any>();
    let userId: string;

    if (existingUser) {
      userId = existingUser.id;
      await db.batch([
        db.prepare('UPDATE "user" SET "emailVerified" = 1, name = COALESCE(NULLIF(name, \'\'), ?), image = COALESCE(image, ?), updatedAt = ? WHERE id = ?')
          .bind(displayName, picture, now, userId),
        db.prepare('INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .bind(userId, existingUser.name || displayName, cleanEmail, now, now)
      ]);
      const hasUsersRow = await db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first();
      if (hasUsersRow) {
        await db.prepare('INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(`set_${userId}`, userId, '12h', 'dark', 1, now).run();
      }
    } else {
      const legacyUser = await db.prepare('SELECT id, name FROM users WHERE email = ?').bind(cleanEmail).first<{ id: string; name: string }>();
      userId = legacyUser ? legacyUser.id : `usr_${crypto.randomUUID()}`;
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO "user" (id, name, email, "emailVerified", image, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?, ?)')
          .bind(userId, displayName, cleanEmail, picture, now, now),
        db.prepare('INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .bind(userId, legacyUser?.name || displayName, cleanEmail, now, now),
        db.prepare('INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(`set_${userId}`, userId, '12h', 'dark', 1, now)
      ]);
    }

    const existingGoogleAccount = await db.prepare(
      'SELECT id FROM "account" WHERE userId = ? AND providerId = \'google\''
    ).bind(userId).first<{ id: string }>();

    if (existingGoogleAccount) {
      await db.prepare(
        'UPDATE "account" SET accessToken = ?, refreshToken = COALESCE(?, refreshToken), idToken = ?, updatedAt = ? WHERE id = ?'
      ).bind(
        tokenData.access_token || null,
        tokenData.refresh_token || null,
        tokenData.id_token || null,
        now,
        existingGoogleAccount.id
      ).run();
    } else {
      await db.prepare(
        'INSERT INTO "account" (id, accountId, providerId, userId, accessToken, refreshToken, idToken, scope, createdAt, updatedAt) VALUES (?, ?, \'google\', ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        crypto.randomUUID(),
        googleSub,
        userId,
        tokenData.access_token || null,
        tokenData.refresh_token || null,
        tokenData.id_token || null,
        tokenData.scope || 'openid email profile',
        now,
        now
      ).run();
    }

    const sessionToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.prepare(
      'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), expiresAt, sessionToken, now, now, userId).run();

    const isSecure = origin.startsWith('https://');
    c.header('Set-Cookie', buildSessionCookie(sessionToken, isSecure));
    return c.redirect(successRedirect);
  } catch (err: any) {
    console.error('[Google OAuth Callback Exception]:', err);
    const reason = err?.message ? `Google authentication failed: ${err.message}` : 'Google authentication failed';
    return c.redirect(`${origin}/?auth_error=${encodeURIComponent(reason)}`);
  }
});

app.post('/sign-out', async (c) => {
  const auth = await resolveAuthSession(c);
  if (auth && c.env.DB) {
    const authHeader = c.req.header('Authorization');
    const cookieHeader = c.req.header('Cookie');
    const cookies = parseCookie(cookieHeader);
    const token = (authHeader && authHeader.startsWith('Bearer ')) ? authHeader.substring(7).trim() : cookies['better-auth.session_token'];
    if (token) {
      await c.env.DB.prepare('DELETE FROM "session" WHERE token = ?').bind(token).run();
    }
  }
  const isSecure = getRequestOrigin(c).startsWith('https://');
  c.header('Set-Cookie', buildSessionCookie('', isSecure, 0));
  return c.json({ success: true });
});

app.get('/get-session', async (c) => {
  const auth = await resolveAuthSession(c);
  if (!auth) {
    return c.json(null);
  }
  return c.json({
    session: {
      userId: auth.userId,
      token: c.req.header('Authorization')?.replace('Bearer ', '') || ''
    },
    user: auth.user
  });
});

app.post('/forget-password', async (c) => {
  const { email, redirectTo } = await c.req.json().catch(() => ({}));
  if (!email) return c.json({ message: 'Email required', code: 'BAD_REQUEST' }, 400);
  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  let user = await db.prepare('SELECT id, name FROM "user" WHERE email = ?').bind(cleanEmail).first<any>();
  if (!user) {
    user = await db.prepare('SELECT id, name FROM users WHERE email = ?').bind(cleanEmail).first<any>();
  }
  if (user) {
    const resetToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    await db.prepare('INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), cleanEmail, resetToken, expiresAt, now, now).run();

    const origin = getRequestOrigin(c);
    const baseRedirect = redirectTo ? sanitizeRedirectUrl(redirectTo, origin) : `${origin}/reset-password`;
    const separator = baseRedirect.includes('?') ? '&' : '?';
    const resetLink = `${baseRedirect}${separator}token=${encodeURIComponent(resetToken)}`;

    const emailResult = await sendWorkerPasswordResetEmail({
      apiKey: c.env.BREVO_API_KEY,
      from: c.env.BREVO_FROM_EMAIL,
      fromName: c.env.BREVO_FROM_NAME,
      email: cleanEmail,
      name: user.name,
      url: resetLink
    });

    if (!emailResult.success) {
      return c.json({
        message: emailResult.error || 'Failed to send password reset email.',
        code: 'EMAIL_DELIVERY_FAILED'
      }, 400);
    }
  }
  return c.json({ status: true });
});

app.post('/reset-password', async (c) => {
  const { newPassword, token } = await c.req.json().catch(() => ({}));
  if (!newPassword || String(newPassword).length < 6 || !token) {
    return c.json({ message: 'New password (min 6 chars) and token required', code: 'BAD_REQUEST' }, 400);
  }
  const db = c.env.DB;
  const now = new Date().toISOString();
  const record = await db.prepare('SELECT * FROM "verification" WHERE value = ? AND expiresAt > ?').bind(token, now).first<any>();
  if (!record) {
    return c.json({ message: 'Invalid or expired reset token', code: 'INVALID_TOKEN' }, 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await db.batch([
    db.prepare('UPDATE "account" SET password = ?, updatedAt = ? WHERE accountId = ?').bind(passwordHash, now, record.identifier),
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE email = ?').bind(passwordHash, now, record.identifier),
    db.prepare('DELETE FROM "verification" WHERE id = ?').bind(record.id)
  ]);

  return c.json({ status: true });
});

app.post('/send-verification-email', async (c) => {
  const { email, callbackURL } = await c.req.json().catch(() => ({}));
  if (!email) return c.json({ message: 'Email required', code: 'BAD_REQUEST' }, 400);
  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  const existingUser = await db.prepare('SELECT id, name FROM "user" WHERE email = ?').bind(cleanEmail).first<any>();

  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), cleanEmail, token, expires, now, now).run();

  const origin = getRequestOrigin(c);
  const targetCallback = callbackURL ? sanitizeRedirectUrl(callbackURL, origin) : `${origin}/verify-email?status=verified`;
  const verifyLink = `${origin}/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent(targetCallback)}`;

  const emailResult = await sendWorkerVerificationEmail({
    apiKey: c.env.BREVO_API_KEY,
    from: c.env.BREVO_FROM_EMAIL,
    fromName: c.env.BREVO_FROM_NAME,
    email: cleanEmail,
    name: existingUser?.name,
    url: verifyLink
  });

  if (!emailResult.success) {
    return c.json({
      message: emailResult.error || 'Failed to send verification email.',
      code: 'EMAIL_DELIVERY_FAILED'
    }, 400);
  }

  return c.json({ status: true });
});

// ==========================================
// 2. Backward-Compatible / Standard Auth Endpoints
// ==========================================

app.post('/register', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = RegisterSchema.safeParse(body);
  
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid input', details: parsed.error.format() }, 400);
  }

  const { name, email, password, headline } = parsed.data;
  const db = c.env.DB;

  try {
    const cleanEmail = email.toLowerCase().trim();
    const existingUser = await db.prepare('SELECT id FROM users WHERE email = ?').bind(cleanEmail).first();
    if (existingUser) {
      return c.json({ success: false, error: 'Email already registered' }, 409);
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const settingsId = `set_${userId}`;

    await db.batch([
      db.prepare(
        'INSERT INTO users (id, name, email, password_hash, headline, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(userId, name, cleanEmail, passwordHash, headline || '', now, now),
      db.prepare(
        'INSERT OR IGNORE INTO "user" (id, name, email, "emailVerified", createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)'
      ).bind(userId, name, cleanEmail, now, now),
      db.prepare(
        'INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(settingsId, userId, '12h', 'dark', 1, now)
    ]);

    const token = await signToken({ userId, email: cleanEmail, name }, c.env.JWT_SECRET);

    const user = {
      id: userId,
      name,
      email: cleanEmail,
      settings: {
        headline: headline || null,
        theme: 'dark'
      }
    };

    return c.json({ success: true, data: { token, user } }, 201);
  } catch (error: any) {
    console.error('Register error:', error);
    return c.json({ success: false, error: 'Failed to register user' }, 500);
  }
});

app.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = LoginSchema.safeParse(body);
  
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid input' }, 400);
  }

  const { email, password } = parsed.data;
  const db = c.env.DB;

  try {
    const cleanEmail = email.toLowerCase().trim();
    const user = await db.prepare(
      `SELECT u.id, u.name, u.email, u.password_hash, u.headline, s.theme 
       FROM users u 
       LEFT JOIN user_settings s ON u.id = s.user_id 
       WHERE u.email = ?`
    ).bind(cleanEmail).first<any>();

    if (!user || !user.password_hash) {
      return c.json({ success: false, error: 'Invalid credentials' }, 401);
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return c.json({ success: false, error: 'Invalid credentials' }, 401);
    }

    const token = await signToken({ userId: user.id, email: user.email, name: user.name }, c.env.JWT_SECRET);

    const userData = {
      id: user.id,
      name: user.name,
      email: user.email,
      settings: {
        headline: user.headline,
        theme: user.theme
      }
    };

    return c.json({ success: true, data: { token, user: userData } });
  } catch (error: any) {
    console.error('Login error:', error);
    return c.json({ success: false, error: 'Failed to login' }, 500);
  }
});

app.get('/me', requireAuth, async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;

  try {
    let user = await db.prepare(
      'SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?'
    ).bind(userId).first<any>();

    if (!user) {
      user = await db.prepare(
        'SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?'
      ).bind(userId).first<any>();
    }

    if (!user) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    const domainUser = await db.prepare(
      'SELECT role, headline, register_number, department, academic_year, section FROM users WHERE id = ?'
    ).bind(userId).first<any>();

    const institution = await db.prepare(
      `SELECT i.id, i.name, i.code, im.role as membership_role, im.status as membership_status
       FROM institution_members im
       JOIN institutions i ON i.id = im.institution_id
       WHERE im.user_id = ? AND im.status = 'active'
       LIMIT 1`
    ).bind(userId).first<any>();

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      image: user.image || null,
      headline: domainUser?.headline || user.headline || '',
      role: (domainUser?.role || 'student') as 'super_admin' | 'professor' | 'student',
      register_number: domainUser?.register_number || null,
      department: domainUser?.department || null,
      academic_year: domainUser?.academic_year || null,
      section: domainUser?.section || null,
      institution: institution ? { id: institution.id, name: institution.name, code: institution.code, role: institution.membership_role } : null,
      created_at: user.created_at,
      updated_at: user.updated_at
    };

    let settings = await db.prepare(
      'SELECT * FROM user_settings WHERE user_id = ?'
    ).bind(userId).first<any>();

    if (!settings) {
      const now = new Date().toISOString();
      await db.prepare(
        'INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(`set_${userId}`, userId, '12h', 'dark', 1, now).run();
      settings = await db.prepare('SELECT * FROM user_settings WHERE user_id = ?').bind(userId).first<any>();
    }

    return c.json({
      success: true,
      data: { user: safeUser, settings }
    });
  } catch (error: any) {
    console.error('Me error:', error);
    return c.json({ success: false, error: 'Failed to fetch user' }, 500);
  }
});

app.post('/logout', async (c) => {
  const isSecure = getRequestOrigin(c).startsWith('https://');
  c.header('Set-Cookie', buildSessionCookie('', isSecure, 0));
  return c.json({ success: true, data: { message: 'Logged out successfully' } });
});

export default app;
