import { Hono } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { signToken, requireAuth, resolveAuthSession } from '../middleware/auth';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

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
    return c.json({ error: { message: 'Email and password are required' } }, 400);
  }

  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();

  let user = await db.prepare(
    'SELECT u.id, u.name, u.email, u.emailVerified, u.image, a.password as account_password, usr.password_hash ' +
    'FROM "user" u ' +
    'LEFT JOIN "account" a ON u.id = a.userId ' +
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
    return c.json({ error: { message: 'Invalid email or password' } }, 400);
  }

  const hash = user.account_password || user.password_hash;
  if (!hash) {
    return c.json({ error: { message: 'Invalid credentials' } }, 400);
  }

  const isValid = await bcrypt.compare(password, hash);
  if (!isValid) {
    return c.json({ error: { message: 'Invalid email or password' } }, 400);
  }

  if (user.emailVerified === 0 || user.emailVerified === false) {
    return c.json({ error: { message: "Your email isn't verified yet.", code: 'EMAIL_NOT_VERIFIED' } }, 403);
  }

  const token = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const sessionId = crypto.randomUUID();

  await db.prepare(
    'INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(sessionId, expiresAt, token, now.toISOString(), now.toISOString(), user.id).run();

  c.header('Set-Cookie', `better-auth.session_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);

  return c.json({
    data: {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
        image: user.image || null
      }
    }
  });
});

app.post('/sign-up/email', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, email, password, callbackURL } = body;
  if (!name || !email || !password || password.length < 6) {
    return c.json({ error: { message: 'Name, email and password (minimum 6 characters) are required.' } }, 400);
  }

  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  const cleanName = String(name).trim();

  const existing = await db.prepare('SELECT id FROM "user" WHERE email = ?').bind(cleanEmail).first();
  if (existing) {
    return c.json({ error: { message: 'An account with this email already exists. Please sign in instead.', code: 'USER_ALREADY_EXISTS' } }, 400);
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

  const baseUrl = c.env.FRONTEND_URL || c.env.BETTER_AUTH_URL || 'http://localhost:5000';
  const verifyLink = `${baseUrl}/api/auth/verify-email?token=${verificationToken}&callbackURL=${encodeURIComponent(callbackURL || (baseUrl + '/verify-email?status=verified'))}`;
  console.log(`[Resend Verification Email] To: ${cleanEmail} URL: ${verifyLink}`);

  return c.json({
    data: {
      user: {
        id: userId,
        name: cleanName,
        email: cleanEmail,
        emailVerified: false
      }
    }
  });
});

app.get('/verify-email', async (c) => {
  const token = c.req.query('token');
  const callbackURL = c.req.query('callbackURL') || '/verify-email?status=verified';
  if (!token) {
    return c.json({ error: { message: 'Verification token required' } }, 400);
  }
  const db = c.env.DB;
  const now = new Date().toISOString();
  const record = await db.prepare('SELECT * FROM "verification" WHERE value = ? AND expiresAt > ?').bind(token, now).first<any>();
  if (!record) {
    return c.json({ error: { message: 'Invalid or expired verification token' } }, 400);
  }

  await db.batch([
    db.prepare('UPDATE "user" SET "emailVerified" = 1, updatedAt = ? WHERE email = ?').bind(now, record.identifier),
    db.prepare('DELETE FROM "verification" WHERE id = ?').bind(record.id)
  ]);

  if (callbackURL) {
    return c.redirect(callbackURL);
  }
  return c.json({ success: true, message: 'Email verified successfully' });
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
  c.header('Set-Cookie', 'better-auth.session_token=; Path=/; HttpOnly; Max-Age=0');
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
  if (!email) return c.json({ error: { message: 'Email required' } }, 400);
  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  const user = await db.prepare('SELECT id, name FROM "user" WHERE email = ?').bind(cleanEmail).first<any>();
  if (user) {
    const resetToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.prepare('INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), cleanEmail, resetToken, expiresAt, new Date().toISOString(), new Date().toISOString()).run();
    const resetLink = `${redirectTo || (c.env.FRONTEND_URL || 'http://localhost:5173') + '/reset-password'}?token=${resetToken}`;
    console.log(`[Password Reset Email] To: ${cleanEmail} Link: ${resetLink}`);
  }
  return c.json({ data: { status: true } });
});

app.post('/reset-password', async (c) => {
  const { newPassword, token } = await c.req.json().catch(() => ({}));
  if (!newPassword || newPassword.length < 6 || !token) {
    return c.json({ error: { message: 'New password (min 6 chars) and token required' } }, 400);
  }
  const db = c.env.DB;
  const now = new Date().toISOString();
  const record = await db.prepare('SELECT * FROM "verification" WHERE value = ? AND expiresAt > ?').bind(token, now).first<any>();
  if (!record) {
    return c.json({ error: { message: 'Invalid or expired reset token' } }, 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await db.batch([
    db.prepare('UPDATE "account" SET password = ?, updatedAt = ? WHERE accountId = ?').bind(passwordHash, now, record.identifier),
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE email = ?').bind(passwordHash, now, record.identifier),
    db.prepare('DELETE FROM "verification" WHERE id = ?').bind(record.id)
  ]);

  return c.json({ data: { status: true } });
});

app.post('/send-verification-email', async (c) => {
  const { email, callbackURL } = await c.req.json().catch(() => ({}));
  if (!email) return c.json({ error: { message: 'Email required' } }, 400);
  const db = c.env.DB;
  const cleanEmail = String(email).toLowerCase().trim();
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await db.prepare('INSERT INTO "verification" (id, identifier, value, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), cleanEmail, token, expires, new Date().toISOString(), new Date().toISOString()).run();
  const baseUrl = c.env.FRONTEND_URL || c.env.BETTER_AUTH_URL || 'http://localhost:5000';
  const verifyLink = `${baseUrl}/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(callbackURL || (baseUrl + '/verify-email?status=verified'))}`;
  console.log(`[Resend Verification Email] To: ${cleanEmail} Link: ${verifyLink}`);
  return c.json({ data: { status: true } });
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

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      image: user.image || null,
      headline: user.headline || '',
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
  return c.json({ success: true, data: { message: 'Logged out successfully' } });
});

export default app;
