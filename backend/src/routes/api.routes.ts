import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PlatformService } from '../services/platform.service.js';
import { SyncService } from '../services/sync.service.js';
import { syncJobService, SyncAdmissionError } from '../services/syncJob.service.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { GoalService } from '../services/goal.service.js';
import { VerificationService } from '../verification/verification.service.js';
import leaderboardRoutes from './leaderboard.routes.js';
import settingsRoutes from './settings.routes.js';
import { getDb } from '../db/database.js';
import { PlatformType } from '../types/index.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';

import { AuthenticatedRequest, resolveAuth, requireAuth } from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { layeredCache } from '../cache/layered-cache.js';

const router = Router();
const platformService = new PlatformService();
const syncService = new SyncService();
const analyticsService = new AnalyticsService();
const goalService = new GoalService();
const verificationService = new VerificationService();

// Resolve active user (Better Auth session or Bearer JWT); anonymous requests have req.userId === undefined
router.use(resolveAuth);
const getUserId = (req: Request): string => {
  const userId = (req as AuthenticatedRequest).userId;
  if (!userId) {
    throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
  }
  return userId;
};

/**
 * GET /api/profile
 */
router.get('/profile', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const userId = getUserId(req);
    const db = isPostgresEnabled() ? (null as any) : getDb();
    let user = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT id, name, email, "emailVerified", image, "createdAt" as created_at, "updatedAt" as updated_at FROM "user" WHERE id = $1',
          [userId]
        )).rows[0] as any
      : db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').get(userId) as any;
    const legacyUser = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT id, name, username, email, headline, role, created_at, updated_at FROM users WHERE id = $1',
          [userId]
        )).rows[0] as any
      : db.prepare('SELECT id, name, username, email, headline, role, created_at, updated_at FROM users WHERE id = ?').get(userId) as any;
    if (!user) {
      user = legacyUser;
    } else {
      user.username = legacyUser?.username ?? null;
      user.role = legacyUser?.role ?? 'student';
    }
    let settings = isPostgresEnabled()
      ? (await postgresAdapter.query('SELECT * FROM user_settings WHERE user_id = $1', [userId])).rows[0]
      : db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    if (!settings && user) {
      const now = new Date().toISOString();
      await withAuthoritativeTransaction(
        {
          operationType: 'insert', entityType: 'user-settings-defaults', entityId: userId,
          payload: { userId, defaults: true }, schemaVersion: 1
        },
        async (client) => {
          if (!legacyUser) {
            await client.query(
              `INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
               VALUES ($1, $2, $3, '', $4, $4) ON CONFLICT (id) DO NOTHING`,
              [userId, user.name || 'CodePulse User', user.email || `${userId}@codepulse.local`, now]
            );
          }
          await client.query(
            `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
             VALUES ($1, $2, '12h', 'dark', 1, $3) ON CONFLICT (user_id) DO NOTHING`,
            [`set_${userId}`, userId, now]
          );
        },
        () => {
          if (!legacyUser) {
            db.prepare(`
              INSERT OR IGNORE INTO users (id, name, email, password_hash, created_at, updated_at)
              VALUES (?, ?, ?, '', ?, ?)
            `).run(userId, user.name || 'CodePulse User', user.email || `${userId}@codepulse.local`, now, now);
          }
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
    res.json({ success: true, data: { user, settings } });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/profile
 */
router.patch('/profile', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { name, username, headline, email, image, auto_sync_interval, theme, is_public } = req.body;
  const db = isPostgresEnabled() ? (null as any) : getDb();
  const now = new Date().toISOString();

  let normalizedUsername: string | null = null;
  if (typeof username === 'string' && username.trim().length > 0) {
    normalizedUsername = username.trim().replace(/^@+/, '');
    if (!/^[a-zA-Z0-9._-]{2,40}$/.test(normalizedUsername)) {
      res.status(400).json({
        success: false,
        error: 'Username must be 2–40 characters using only letters, numbers, ".", "_", or "-".'
      });
      return;
    }
    const existing = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id != $2',
          [normalizedUsername, userId]
        )).rows[0] as { id: string } | undefined
      : db
          .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
          .get(normalizedUsername, userId) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({
        success: false,
        error: 'That username is already taken. Please choose another.'
      });
      return;
    }
  }

  await withAuthoritativeTransaction(
    {
      operationType: 'update',
      entityType: 'profile-and-settings',
      entityId: userId,
      payload: { userId, fields: Object.keys(req.body).filter((key) => key !== 'password') },
      schemaVersion: 1
    },
    async (client) => {
      if (name || normalizedUsername || headline || email || image !== undefined) {
        await client.query(
          `UPDATE users
           SET name = COALESCE($1, name),
               username = COALESCE($2, username),
               headline = COALESCE($3, headline),
               email = COALESCE($4, email),
               image = COALESCE($5, image),
               updated_at = $6
           WHERE id = $7`,
          [name || null, normalizedUsername, headline || null, email || null, image ?? null, now, userId]
        );
        await client.query(
          `UPDATE "user"
           SET name = COALESCE($1, name),
               email = COALESCE($2, email),
               image = COALESCE($3, image),
               "updatedAt" = $4
           WHERE id = $5`,
          [name || null, email || null, image ?? null, now, userId]
        );
      }
      if (auto_sync_interval || theme || typeof is_public === 'boolean') {
        const isPublicInt = typeof is_public === 'boolean' ? (is_public ? 1 : 0) : null;
        await client.query(
          `UPDATE user_settings
           SET auto_sync_interval = COALESCE($1, auto_sync_interval),
               theme = COALESCE($2, theme),
               is_public = COALESCE($3, is_public),
               updated_at = $4
           WHERE user_id = $5`,
          [auto_sync_interval || null, theme || null, isPublicInt, now, userId]
        );
      }
    },
    () => {
    if (name || normalizedUsername || headline || email || image !== undefined) {
      try {
        db.prepare(`
        UPDATE users
        SET name = COALESCE(?, name),
            username = COALESCE(?, username),
            headline = COALESCE(?, headline),
            email = COALESCE(?, email),
            image = COALESCE(?, image),
            updated_at = ?
        WHERE id = ?
        `).run(name || null, normalizedUsername, headline || null, email || null, image ?? null, now, userId);
      } catch {
        try {
          db.exec('ALTER TABLE users ADD COLUMN image TEXT;');
          db.prepare(`
          UPDATE users
          SET name = COALESCE(?, name),
              username = COALESCE(?, username),
              headline = COALESCE(?, headline),
              email = COALESCE(?, email),
              image = COALESCE(?, image),
              updated_at = ?
          WHERE id = ?
          `).run(name || null, normalizedUsername, headline || null, email || null, image ?? null, now, userId);
        } catch {}
      }

      try {
        db.prepare(`
        UPDATE "user"
        SET name = COALESCE(?, name),
            email = COALESCE(?, email),
            image = COALESCE(?, image),
            updatedAt = ?
        WHERE id = ?
        `).run(name || null, email || null, image ?? null, now, userId);
      } catch {}
    }

    if (auto_sync_interval || theme || typeof is_public === 'boolean') {
      const isPublicInt = typeof is_public === 'boolean' ? (is_public ? 1 : 0) : null;
      db.prepare(`
      UPDATE user_settings
      SET auto_sync_interval = COALESCE(?, auto_sync_interval),
          theme = COALESCE(?, theme),
          is_public = COALESCE(?, is_public),
          updated_at = ?
      WHERE user_id = ?
      `).run(auto_sync_interval || null, theme || null, isPublicInt, now, userId);
    }
  });

  let updatedUser = isPostgresEnabled()
    ? (await postgresAdapter.query('SELECT id, name, email, "emailVerified", image, "createdAt" as created_at, "updatedAt" as updated_at FROM "user" WHERE id = $1', [userId])).rows[0] as any
    : db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').get(userId) as any;
  const updatedLegacy = isPostgresEnabled()
    ? (await postgresAdapter.query('SELECT id, name, username, email, headline, created_at, updated_at FROM users WHERE id = $1', [userId])).rows[0] as any
    : db.prepare('SELECT id, name, username, email, headline, created_at, updated_at FROM users WHERE id = ?').get(userId) as any;
  if (!updatedUser) {
    updatedUser = updatedLegacy;
  } else if (updatedLegacy) {
    updatedUser.username = updatedLegacy.username ?? null;
  }
  const updatedSettings = isPostgresEnabled()
    ? (await postgresAdapter.query('SELECT * FROM user_settings WHERE user_id = $1', [userId])).rows[0]
    : db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);

  await Promise.all([
    layeredCache.bumpScopeVersion(`student:${userId}`),
    layeredCache.bumpScopeVersion(`public_profile:${userId}`),
    layeredCache.bumpScopeVersion('leaderboard:global')
  ]).catch(() => {});

  res.json({ success: true, data: { user: updatedUser, settings: updatedSettings } });
});

function deriveUserHandle(user: { name?: string | null; email?: string | null }): string {
  if (user.name) {
    const slug = user.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }
  if (user.email) {
    return user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  }
  return 'developer';
}

/**
 * GET /api/public/profile/:handle
 * Publicly fetch another user's progress & stats by their handle
 */
router.get('/public/profile/:handle', async (req: Request, res: Response) => {
  try {
    const rawHandle = String(req.params.handle || '').replace(/^@+/, '').trim().toLowerCase();
    if (!rawHandle) {
      res.status(400).json({ success: false, error: 'Profile handle is required' });
      return;
    }

    const db = isPostgresEnabled() ? (null as any) : getDb();
    const candidates: Array<{
      id: string;
      name: string;
      username?: string | null;
      email?: string | null;
      headline?: string | null;
      bio?: string | null;
      location?: string | null;
      website?: string | null;
      profession?: string | null;
      organization?: string | null;
      industry?: string | null;
      interests?: string | null;
      image?: string | null;
      avatar_url?: string | null;
      is_public?: number;
      created_at?: string;
      updated_at?: string;
    }> = [];

    try {
      const authUsers = isPostgresEnabled()
        ? (await postgresAdapter.query(
            'SELECT id, name, email, image, "createdAt" as created_at, "updatedAt" as updated_at FROM "user"'
          )).rows as any[]
        : db
            .prepare('SELECT id, name, email, image, createdAt as created_at, updatedAt as updated_at FROM "user"')
            .all() as any[];
      candidates.push(...authUsers);
    } catch {
      // Better Auth table may not exist in minimal test DBs
    }

    try {
      const appUsers = isPostgresEnabled()
        ? (await postgresAdapter.query(`
            SELECT id, name, username, email, headline, bio, location, website,
                   profession, organization, industry, interests, image, avatar_url,
                   is_public, created_at, updated_at
            FROM users
          `)).rows as any[]
        : db
            .prepare(`
              SELECT id, name, username, email, headline, bio, location, website,
                     profession, organization, industry, interests, image, avatar_url,
                     is_public, created_at, updated_at
              FROM users
            `)
            .all() as any[];
      for (const appUser of appUsers) {
        const existing = candidates.find((c) => c.id === appUser.id);
        if (existing) {
          existing.username = appUser.username ?? existing.username;
          existing.headline = appUser.headline ?? existing.headline;
          existing.bio = appUser.bio ?? existing.bio;
          existing.location = appUser.location ?? existing.location;
          existing.website = appUser.website ?? existing.website;
          existing.profession = appUser.profession ?? existing.profession;
          existing.organization = appUser.organization ?? existing.organization;
          existing.industry = appUser.industry ?? existing.industry;
          existing.interests = appUser.interests ?? existing.interests;
          existing.is_public = appUser.is_public ?? existing.is_public;
          existing.image = appUser.avatar_url || existing.image || appUser.image;
        } else {
          candidates.push(appUser);
        }
      }
    } catch {}

    const matched = candidates.find(
      (u) =>
        (u.username && u.username.toLowerCase() === rawHandle) ||
        deriveUserHandle(u) === rawHandle ||
        u.id.toLowerCase() === rawHandle
    );

    if (!matched) {
      res.status(404).json({ success: false, error: 'Public profile not found' });
      return;
    }

    let isPublic = matched.is_public !== 0;
    let showCodingStats = true;
    let showActivityHistory = true;
    let showSocialLinks = true;
    let showProfessionalInfo = true;
    let showEducation = true;

    try {
      const settings = isPostgresEnabled()
        ? (await postgresAdapter.query(`
            SELECT is_public, show_coding_stats, show_activity_history,
                   show_social_links, show_professional_info, show_education
            FROM user_settings WHERE user_id = $1
          `, [matched.id])).rows[0] as any
        : db
            .prepare(`
              SELECT is_public, show_coding_stats, show_activity_history,
                     show_social_links, show_professional_info, show_education
              FROM user_settings WHERE user_id = ?
            `)
            .get(matched.id) as any;
      if (settings) {
        if (settings.is_public === 0) isPublic = false;
        showCodingStats = settings.show_coding_stats !== 0;
        showActivityHistory = settings.show_activity_history !== 0;
        showSocialLinks = settings.show_social_links !== 0;
        showProfessionalInfo = settings.show_professional_info !== 0;
        showEducation = settings.show_education !== 0;
      }
    } catch {}

    if (!isPublic) {
      res.status(403).json({ success: false, error: 'This profile is private' });
      return;
    }

    const period = (req.query.period as string) || '30d';
    const platformFilter = req.query.platform as string | undefined;

    const rawPlatforms = showCodingStats ? await platformService.getPlatformAccountsWithStats(matched.id) : [];
    const platforms = rawPlatforms.filter((p) => p.connected && p.is_verified);
    const overview = showCodingStats
      ? await analyticsService.getDashboardOverview(matched.id)
      : { total_solved: 0, easy_solved: 0, medium_solved: 0, hard_solved: 0, current_streak: 0, longest_streak: 0, active_days: 0, platforms_connected: 0 };
    const activityData = showActivityHistory ? await analyticsService.getCodingActivity(matched.id, platformFilter) : [];
    const difficultyData = showCodingStats ? await analyticsService.getDifficultyDistribution(matched.id) : { easy: 0, medium: 0, hard: 0 };
    const topicsData = showCodingStats ? await analyticsService.getTopicDistribution(matched.id) : [];
    const chartData = showActivityHistory ? await analyticsService.getProblemsSolvedHistory(matched.id, period) : [];
    const contests = showCodingStats ? await analyticsService.getContests(matched.id) : [];

    let parsedInterests: string[] = [];
    if (showProfessionalInfo && matched.interests) {
      try {
        const arr = JSON.parse(matched.interests);
        if (Array.isArray(arr)) parsedInterests = arr;
      } catch {}
    }

    const education = showEducation
      ? (isPostgresEnabled()
          ? (await postgresAdapter.query('SELECT id, education_level, degree, field_of_study, institution, graduation_year FROM user_education WHERE user_id = $1', [matched.id])).rows
          : db.prepare('SELECT id, education_level, degree, field_of_study, institution, graduation_year FROM user_education WHERE user_id = ?').all(matched.id))
      : [];
    const socialLinks = showSocialLinks
      ? (isPostgresEnabled()
          ? (await postgresAdapter.query('SELECT id, platform, label, url FROM user_social_links WHERE user_id = $1 ORDER BY display_order ASC', [matched.id])).rows
          : db.prepare('SELECT id, platform, label, url FROM user_social_links WHERE user_id = ? ORDER BY display_order ASC').all(matched.id))
      : [];

    res.json({
      success: true,
      data: {
        handle: matched.username || deriveUserHandle(matched),
        isPublic: true,
        visibility: {
          show_coding_stats: showCodingStats,
          show_activity_history: showActivityHistory,
          show_social_links: showSocialLinks,
          show_professional_info: showProfessionalInfo,
          show_education: showEducation
        },
        user: {
          id: '',
          name: matched.name,
          username: matched.username || deriveUserHandle(matched),
          email: '',
          headline: matched.headline || undefined,
          bio: matched.bio || undefined,
          location: matched.location || undefined,
          website: matched.website || undefined,
          image: matched.avatar_url || matched.image || undefined,
          created_at: matched.created_at || new Date().toISOString(),
          updated_at: matched.updated_at || new Date().toISOString()
        },
        professional: showProfessionalInfo
          ? {
              profession: matched.profession || '',
              organization: matched.organization || '',
              industry: matched.industry || '',
              interests: parsedInterests
            }
          : null,
        education,
        social_links: socialLinks,
        platforms,
        overview,
        activityData,
        difficultyData,
        topicsData,
        chartData,
        contests
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/platforms
 */
router.get('/platforms', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const platforms = await platformService.getPlatformAccountsWithStats(userId);
    res.json({ success: true, data: platforms });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/platforms/connect
 */
const ConnectSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  username: z.string().min(1, 'Profile link or username is required').max(500)
});

router.post('/platforms/connect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const body = {
      platform: req.body.platform,
      username: req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url
    };
    const validated = ConnectSchema.parse(body);
    const result = await platformService.connectPlatform(userId, validated.platform, validated.username);
    await Promise.all([
      layeredCache.bumpScopeVersion(`student:${userId}`),
      layeredCache.bumpScopeVersion(`public_profile:${userId}`),
      layeredCache.bumpScopeVersion('leaderboard:global'),
    ]);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/platforms/link
 * Links a platform immediately as Unverified (Option B) and fetches personal dashboard stats.
 */
router.post('/platforms/link', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const body = {
      platform: req.body.platform,
      username: req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url
    };
    const validated = ConnectSchema.parse(body);
    const result = await platformService.linkUnverifiedPlatform(userId, validated.platform, validated.username);
    await layeredCache.bumpScopeVersion(`student:${userId}`);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * Verification Schemas
 */
const VerificationStartSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  username: z.string().min(1, 'Profile link or username is required').max(500)
});

const VerificationConfirmSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']),
  token: z.string().optional()
});

const VerificationPlatformQuerySchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder'])
});

const handleStartVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const body = {
      platform: req.body.platform,
      username: req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url
    };
    const validated = VerificationStartSchema.parse(body);
    const result = await verificationService.startVerification(userId, validated.platform, validated.username);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleConfirmVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const result = await verificationService.confirmVerification(userId, validated.platform, validated.token);
    if (!result.verified) {
      res.status(400).json({ success: false, error: result.message, data: result });
      return;
    }
    await Promise.all([
      layeredCache.bumpScopeVersion(`student:${userId}`),
      layeredCache.bumpScopeVersion(`public_profile:${userId}`),
      layeredCache.bumpScopeVersion('leaderboard:global'),
    ]);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleGetVerificationStatus = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationPlatformQuerySchema.parse({ platform: req.query.platform });
    const status = await verificationService.getVerificationStatus(userId, validated.platform);
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleResendVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const result = await verificationService.resendChallenge(userId, validated.platform);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

const handleCancelVerification = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const validated = VerificationConfirmSchema.parse(req.body);
    const cancelled = await verificationService.cancelChallenge(userId, validated.platform);
    res.json({ success: true, data: { cancelled } });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

/**
 * POST /api/profiles/verification/start and /api/platforms/verification/start
 */
router.post('/profiles/verification/start', requireAuth, handleStartVerification);
router.post('/platforms/verification/start', requireAuth, handleStartVerification);

/**
 * POST /api/profiles/verification/confirm and /api/platforms/verification/confirm
 */
router.post('/profiles/verification/confirm', requireAuth, handleConfirmVerification);
router.post('/platforms/verification/confirm', requireAuth, handleConfirmVerification);

/**
 * GET /api/profiles/verification/status and /api/platforms/verification/status
 */
router.get('/profiles/verification/status', requireAuth, handleGetVerificationStatus);
router.get('/platforms/verification/status', requireAuth, handleGetVerificationStatus);

/**
 * POST /api/profiles/verification/resend and /api/platforms/verification/resend
 */
router.post('/profiles/verification/resend', requireAuth, handleResendVerification);
router.post('/platforms/verification/resend', requireAuth, handleResendVerification);

/**
 * POST /api/profiles/verification/cancel and /api/platforms/verification/cancel
 */
router.post('/profiles/verification/cancel', requireAuth, handleCancelVerification);
router.post('/platforms/verification/cancel', requireAuth, handleCancelVerification);

/**
 * AtCoder-specific route aliases (parity with Worker API)
 */
router.post('/platforms/atcoder/connect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const rawInput = req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url;
    if (!rawInput) {
      res.status(400).json({ success: false, error: 'AtCoder profile link or username is required' });
      return;
    }
    const validated = ConnectSchema.parse({ platform: 'atcoder', username: String(rawInput) });
    const data = await platformService.connectPlatform(userId, 'atcoder', validated.username);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Failed to connect AtCoder account' });
  }
});

router.post('/platforms/atcoder/verification/start', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const username = req.body.username || req.body.url || req.body.profileUrl || req.body.profile_url;
    if (!username) {
      res.status(400).json({ success: false, error: 'AtCoder profile link or username is required' });
      return;
    }
    const validated = VerificationStartSchema.parse({ platform: 'atcoder', username: String(username) });
    const result = await verificationService.startVerification(userId, 'atcoder', validated.username);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/platforms/atcoder/verification/check', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const result = await verificationService.confirmVerification(userId, 'atcoder', req.body?.token);
    if (!result.verified) {
      res.status(400).json({ success: false, verified: false, error: result.message, data: result });
      return;
    }
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/platforms/atcoder/verification/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const result = await verificationService.getVerificationStatus(userId, 'atcoder');
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/platforms/atcoder/disconnect', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const removed = await platformService.disconnectPlatform(userId, 'atcoder');
    await Promise.all([
      layeredCache.bumpScopeVersion(`student:${userId}`),
      layeredCache.bumpScopeVersion(`public_profile:${userId}`),
      layeredCache.bumpScopeVersion('leaderboard:global'),
    ]);
    res.json({ success: true, data: { removed, message: 'Disconnected atcoder successfully' } });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Failed to disconnect AtCoder' });
  }
});

/**
 * DELETE /api/platforms/:platform
 */
router.delete('/platforms/:platform', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const platform = req.params.platform as PlatformType;
    const removed = await platformService.disconnectPlatform(userId, platform);
    await Promise.all([
      layeredCache.bumpScopeVersion(`student:${userId}`),
      layeredCache.bumpScopeVersion(`public_profile:${userId}`),
      layeredCache.bumpScopeVersion('leaderboard:global'),
    ]);
    res.json({ success: true, data: { removed } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/sync/eligibility
 */
router.get('/sync/eligibility', requireAuth, async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const eligibility = await syncJobService.getSyncEligibility(getUserId(req));
    res.json({ success: true, data: eligibility });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/sync
 */
router.post('/sync', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const job = await syncJobService.enqueueSyncJob(userId, {
      requestType: 'regular',
      strictPlatformCheck: true
    });
    res.status(202).json({
      success: true,
      message: job.alreadyActive ? 'Sync already in progress' : 'Sync started',
      jobId: job.jobId,
      status: job.status,
      alreadyActive: job.alreadyActive,
      platforms: job.platforms
    });
  } catch (err: any) {
    if (err instanceof SyncAdmissionError) {
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      const eligibility = err.eligibility ?? (await syncJobService.getSyncEligibility(getUserId(req)).catch(() => undefined));
      res.status(err.httpStatus).json({
        success: false,
        code: err.code,
        error: err.message,
        retryAfterSeconds: err.retryAfterSeconds ?? 0,
        eligibility
      });
      return;
    }
    const status = err?.message === 'STANDBY_READ_ONLY' || err?.message === 'WRITE_AUTHORITY_UNAVAILABLE' ? 503 : 500;
    res.status(status).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/sync/:jobId
 */
router.get('/sync/:jobId', requireAuth, async (req: Request, res: Response) => {
  try {
    const job = await syncJobService.getSyncJobStatus(String(req.params.jobId), getUserId(req));
    if (!job) {
      res.status(404).json({ success: false, error: 'Sync job not found' });
      return;
    }
    res.json({ success: true, job });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/sync/:platform
 */
router.post('/sync/:platform', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const platform = String(req.params.platform).toLowerCase() as PlatformType;
    const job = await syncJobService.enqueueSyncJob(userId, {
      requestType: 'regular',
      platform,
      strictPlatformCheck: true
    });
    res.status(202).json({
      success: true,
      message: job.alreadyActive ? 'Sync already in progress' : 'Sync started',
      jobId: job.jobId,
      status: job.status,
      alreadyActive: job.alreadyActive,
      platforms: job.platforms
    });
  } catch (err: any) {
    if (err instanceof SyncAdmissionError) {
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      res.status(err.httpStatus).json({
        success: false,
        code: err.code,
        error: err.message,
        retryAfterSeconds: err.retryAfterSeconds ?? 0
      });
      return;
    }
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/stats
 */
/**
 * GET /api/dashboard/summary
 * Consolidated student dashboard endpoint backed by L2a/L2b layered cache.
 */
router.get('/dashboard/summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const period = (req.query.period as string) || '30d';
    const activityPlatform = (req.query.platform as string) || 'all';
    res.setHeader('Cache-Control', 'private, no-store');

    const { data, cacheHit, cachedAt } = await layeredCache.readThrough({
      resource: 'student_dashboard',
      scope: 'student',
      scopeId: userId,
      params: `${period}:${activityPlatform}`,
      loader: async () => {
        const [
          userRes,
          settingsRes,
          platforms,
          overview,
          chartHistory,
          activity,
          goals,
          recentProblems,
          difficulty,
          topics,
          insights,
          contests
        ] = await Promise.all([
          isPostgresEnabled()
            ? postgresAdapter.query(
                'SELECT id, name, username, email, headline, image, role, is_public, created_at, updated_at FROM users WHERE id = $1',
                [userId]
              ).then((r) => r.rows[0] || null)
            : Promise.resolve(
                getDb().prepare('SELECT id, name, username, email, headline, image, role, is_public, created_at, updated_at FROM users WHERE id = ?').get(userId) || null
              ),
          isPostgresEnabled()
            ? postgresAdapter.query('SELECT * FROM user_settings WHERE user_id = $1', [userId]).then((r) => r.rows[0] || null)
            : Promise.resolve(getDb().prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) || null),
          platformService.getPlatformAccountsWithStats(userId),
          analyticsService.getDashboardOverview(userId),
          analyticsService.getProblemsSolvedHistory(userId, period),
          analyticsService.getCodingActivity(userId, activityPlatform === 'all' ? undefined : activityPlatform),
          goalService.getGoals(userId),
          analyticsService.getRecentActivity(userId, 50),
          analyticsService.getDifficultyDistribution(userId),
          analyticsService.getTopicDistribution(userId),
          analyticsService.getSmartInsights(userId),
          analyticsService.getContests(userId)
        ]);

        return {
          profile: { user: userRes, settings: settingsRes },
          codingSummary: overview,
          platformSummaries: platforms,
          chartHistory,
          activity,
          recentActivity: recentProblems,
          goalsSummary: { total: goals.length, items: goals },
          analytics: { difficulty, topics, insights },
          contests,
          syncStatus: {
            last_synced_at: overview.last_synced_at || null
          },
          freshness: {
            cachedAt: new Date().toISOString(),
            source: 'postgresql-snapshot'
          }
        };
      }
    });

    res.setHeader('X-Cache', cacheHit === 'miss' ? 'MISS' : `HIT-${cacheHit.toUpperCase()}`);
    res.json({ success: true, data: { ...data, freshness: { ...data.freshness, cacheHit, servedAt: cachedAt } } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/stats', requireAuth, async (req: Request, res: Response) => {
  try {
    const overview = await analyticsService.getDashboardOverview(getUserId(req));
    res.json({ success: true, data: overview });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/stats/history
 */
router.get('/stats/history', requireAuth, async (req: Request, res: Response) => {
  try {
    const period = (req.query.period as string) || '30d';
    const history = await analyticsService.getProblemsSolvedHistory(getUserId(req), period);
    res.json({ success: true, data: history });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/problems
 */
router.get('/problems', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsedLimit = parseInt(req.query.limit as string, 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(200, Math.max(1, parsedLimit)) : 50;
    const problems = await analyticsService.getRecentActivity(getUserId(req), limit);
    res.json({ success: true, data: problems });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/problems/atcoder-categories
 */
router.get('/problems/atcoder-categories', requireAuth, async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getAtCoderIndexCounts(getUserId(req));
    res.json({ success: true, data });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/activity
 */
router.get('/activity', requireAuth, async (req: Request, res: Response) => {
  try {
    const platform = req.query.platform as string | undefined;
    const activity = await analyticsService.getCodingActivity(getUserId(req), platform);
    res.json({ success: true, data: activity });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/goals
 */
router.get('/goals', requireAuth, async (req: Request, res: Response) => {
  try {
    const goals = await goalService.getGoals(getUserId(req));
    res.json({ success: true, data: goals });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/goals
 */
const GoalSchema = z.object({
  title: z.string().min(1, 'Goal title is required'),
  goal_type: z.enum(['problems_solved', 'active_days', 'contest_rating', 'contest_count', 'platform_solved']),
  target: z.number().positive('Target must be positive'),
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD')
});

router.post('/goals', requireAuth, async (req: Request, res: Response) => {
  try {
    const validated = GoalSchema.parse(req.body);
    const created = await goalService.createGoal(getUserId(req), validated);
    await layeredCache.bumpScopeVersion(`student:${getUserId(req)}`);
    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/goals/:id
 */
router.delete('/goals/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const deleted = await goalService.deleteGoal(getUserId(req), req.params.id);
    await layeredCache.bumpScopeVersion(`student:${getUserId(req)}`);
    res.json({ success: true, data: { deleted } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/contests
 */
router.get('/contests', requireAuth, async (req: Request, res: Response) => {
  try {
    const contests = await analyticsService.getContests(getUserId(req));
    res.json({ success: true, data: contests });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/analytics
 */
router.get('/analytics', requireAuth, async (req: Request, res: Response) => {
  try {
    const difficulty = await analyticsService.getDifficultyDistribution(getUserId(req));
    const topics = await analyticsService.getTopicDistribution(getUserId(req));
    const insights = await analyticsService.getSmartInsights(getUserId(req));

    res.json({
      success: true,
      data: {
        difficulty,
        topics,
        insights
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * GET /api/sync-logs
 */
router.get('/sync-logs', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const logs = isPostgresEnabled()
      ? (await postgresAdapter.query(
          'SELECT * FROM sync_logs WHERE user_id = $1 ORDER BY started_at DESC LIMIT 50',
          [userId]
        )).rows
      : getDb().prepare(`
          SELECT * FROM sync_logs WHERE user_id = ? ORDER BY started_at DESC LIMIT 50
        `).all(userId);
    res.json({ success: true, data: logs });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.use('/leaderboard', leaderboardRoutes);
router.use('/settings', settingsRoutes);

export default router;
