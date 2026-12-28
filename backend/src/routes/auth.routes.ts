import express, { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import crypto from 'crypto';
import { getDb } from '../db/database.js';
import { AuthenticatedRequest, JWT_SECRET, requireAuth, resolveAuth } from '../middleware/auth.middleware.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

const router = Router();
const jsonParser = express.json({ limit: '1mb' });

const RegisterSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address'),
  password: z
    .string()
    .min(15, 'Password must be at least 15 characters')
    .max(64, 'Password must be at most 64 characters')
    .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, 'Password exceeds 72-byte bcrypt limit'),
  headline: z.string().max(200).optional()
});

const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});

/**
 * POST /api/auth/register (Backward-compatibility)
 */
router.post('/register', jsonParser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const validated = RegisterSchema.parse(req.body);
    const db = isPostgresEnabled() ? (null as any) : getDb();

    const existing = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT id FROM users WHERE email = $1', [validated.email])).rows[0]
      : db.prepare('SELECT id FROM users WHERE email = ?').get(validated.email);
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email already exists' });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(validated.password, salt);
    const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    await withAuthoritativeTransaction(
      {
        operationType: 'insert',
        entityType: 'user-registration',
        entityId: userId,
        payload: { userId, email: validated.email, name: validated.name },
        schemaVersion: 1
      },
      async (client) => {
        await client.query(
          `INSERT INTO users (id, name, email, password_hash, headline, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [userId, validated.name, validated.email, passwordHash, validated.headline || '', now, now]
        );
        await client.query(
          `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, TRUE, $4, $5) ON CONFLICT DO NOTHING`,
          [userId, validated.name, validated.email, now, now]
        );
        await client.query(
          `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
           VALUES ($1, $2, '12h', 'dark', 1, $3) ON CONFLICT (user_id) DO NOTHING`,
          [`set_${userId}`, userId, now]
        );
      },
      () => {
        db.prepare(`
          INSERT INTO users (id, name, email, password_hash, headline, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(userId, validated.name, validated.email, passwordHash, validated.headline || '', now, now);

        db.prepare(`
          INSERT OR IGNORE INTO "user" (id, name, email, "emailVerified", createdAt, updatedAt)
          VALUES (?, ?, ?, 1, ?, ?)
        `).run(userId, validated.name, validated.email, now, now);

        db.prepare(`
          INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
          VALUES (?, ?, '12h', 'dark', 1, ?)
        `).run(`set_${userId}`, userId, now);
      }
    );

    const token = jwt.sign(
      { userId, email: validated.email, name: validated.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const user = {
      id: userId,
      name: validated.name,
      email: validated.email,
      headline: validated.headline || '',
      created_at: now,
      updated_at: now
    };

    res.status(201).json({
      success: true,
      data: {
        token,
        user
      }
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ success: false, error: err.issues?.[0]?.message || 'Validation error' });
      return;
    }
    console.error('[AuthRegisterError]', err);
    res.status(500).json({ success: false, error: 'Registration failed. Please try again.' });
  }
});

/**
 * POST /api/auth/login (Backward-compatibility)
 */
router.post('/login', jsonParser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const validated = LoginSchema.parse(req.body);
    const user = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT * FROM users WHERE email = $1', [validated.email])).rows[0] as any
      : getDb().prepare('SELECT * FROM users WHERE email = ?').get(validated.email) as any;
    if (!user || !user.password_hash) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    const isMatch = await bcrypt.compare(validated.password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ success: false, error: 'Invalid email or password' });
      return;
    }

    const baUser = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT "emailVerified" FROM "user" WHERE id = $1 OR email = $2 LIMIT 1', [user.id, validated.email])).rows[0] as any
      : getDb().prepare('SELECT emailVerified FROM "user" WHERE id = ? OR email = ? LIMIT 1').get(user.id, validated.email) as any;

    if (baUser && !baUser.emailVerified) {
      res.status(403).json({
        success: false,
        error: 'Please verify your email before signing in.',
        code: 'EMAIL_NOT_VERIFIED'
      });
      return;
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      headline: user.headline,
      created_at: user.created_at,
      updated_at: user.updated_at
    };

    res.json({
      success: true,
      data: {
        token,
        user: safeUser
      }
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ success: false, error: err.issues?.[0]?.message || 'Validation error' });
      return;
    }
    console.error('[AuthLoginError]', err);
    res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
  }
});

/**
 * GET /api/auth/me
 * Retrieves active session user and their profile settings.
 */
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    const db = isPostgresEnabled() ? (null as any) : getDb();
    // Check Better Auth user table first, fall back to users table
    let user: any;
    if (isPostgresEnabled()) {
      user = (await postgresAdapter.query(
        'SELECT id, name, email, "emailVerified", image, "createdAt" as created_at, "updatedAt" as updated_at FROM "user" WHERE id = $1',
        [userId]
      )).rows[0];
      if (!user) {
        user = (await postgresAdapter.query(
          'SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = $1',
          [userId]
        )).rows[0];
      }
    } else {
      user = db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').get(userId) as any;
      if (!user) {
        user = db.prepare('SELECT id, name, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId) as any;
      }
    }

    if (!user) {
      res.status(404).json({ success: false, error: 'User profile not found' });
      return;
    }

    // Clean user object (never return password hashes or sensitive fields)
    const roleRow = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT role FROM users WHERE id = $1', [userId])).rows[0]
      : (db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as any);
    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      image: user.image || null,
      headline: user.headline || '',
      role: roleRow?.role || user.role || 'student',
      created_at: user.created_at,
      updated_at: user.updated_at
    };

    let settings = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT * FROM user_settings WHERE user_id = $1', [userId])).rows[0]
      : (db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as any);
    if (!settings) {
      const now = new Date().toISOString();
      await withAuthoritativeTransaction(
        {
          operationType: 'insert',
          entityType: 'user-settings-defaults',
          entityId: userId,
          payload: { userId, defaults: true },
          schemaVersion: 1
        },
        async (client) => {
          await client.query(
            `INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
             VALUES ($1, $2, $3, '', $4, $4) ON CONFLICT (id) DO NOTHING`,
            [userId, safeUser.name || 'CodePulse User', safeUser.email || `${userId}@codepulse.local`, now]
          );
          await client.query(
            `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
             VALUES ($1, $2, '12h', 'dark', 1, $3) ON CONFLICT (user_id) DO NOTHING`,
            [`set_${userId}`, userId, now]
          );
        },
        () => {
          db.prepare(`
            INSERT OR IGNORE INTO users (id, name, email, password_hash, created_at, updated_at)
            VALUES (?, ?, ?, '', ?, ?)
          `).run(userId, safeUser.name || 'CodePulse User', safeUser.email || `${userId}@codepulse.local`, now, now);
          db.prepare(`
            INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
            VALUES (?, ?, '12h', 'dark', 1, ?)
          `).run(`set_${userId}`, userId, now);
        }
      );
      settings = isPostgresEnabled()
        ? (await postgresAdapter.query('SELECT * FROM user_settings WHERE user_id = $1', [userId])).rows[0]
        : db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    }

    res.json({
      success: true,
      data: {
        user: safeUser,
        settings
      }
    });
  } catch (err: any) {
    console.error('[AuthMeError]', err);
    res.status(500).json({ success: false, error: 'Failed to retrieve authenticated session' });
  }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

export default router;
