import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, resolveAuth } from '../middleware/auth';
import { PlatformService } from '../services/platform';
import { SyncService } from '../services/sync';
import { AnalyticsService } from '../services/analytics';
import { GoalService } from '../services/goal';
import { VerificationService } from '../services/verification';
import practiceRoutes from './practice';
import leaderboardRoutes from './leaderboard';
import settingsRoutes from './settings';
import professorRoutes from './professor';
import adminRoutes from './admin';
import assignmentsRoutes from './assignments';
import enrollmentRoutes from './enrollment';
import campusRoutes from './campus';
import type { AppEnv, PlatformType } from '../types';

const app = new Hono<AppEnv>();

// Default user resolution middleware across api routes
app.use('*', resolveAuth);

const GoalSchema = z.object({
  title: z.string().min(1),
  goal_type: z.enum(['problems_solved', 'active_days', 'contest_rating', 'contest_count', 'platform_solved']),
  target: z.number().positive(),
  platform: z.enum(['leetcode', 'codechef', 'geeksforgeeks', 'codeforces', 'atcoder']).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

app.get('/profile', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  let user = await db.prepare(
    'SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?'
  ).bind(userId).first<any>();

  const legacyUser = await db.prepare(
    'SELECT id, name, username, email, headline, role, register_number, department, academic_year, section, created_at, updated_at FROM users WHERE id = ?'
  ).bind(userId).first<any>();

  const institution = await db.prepare(
    `SELECT i.id, i.name, i.code, im.role as membership_role
     FROM institution_members im
     JOIN institutions i ON i.id = im.institution_id
     WHERE im.user_id = ? AND im.status = 'active'
     LIMIT 1`
  ).bind(userId).first<any>();

  if (!user) {
    user = legacyUser;
  } else if (legacyUser) {
    user.username = legacyUser.username ?? null;
    user.role = legacyUser.role ?? 'student';
    user.register_number = legacyUser.register_number ?? null;
    user.department = legacyUser.department ?? null;
    user.academic_year = legacyUser.academic_year ?? null;
    user.section = legacyUser.section ?? null;
  }
  if (user) {
    user.role = user.role || 'student';
    user.institution = institution ? { id: institution.id, name: institution.name, code: institution.code, role: institution.membership_role } : null;
  }

  let settings = await db.prepare(
    'SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, is_public, updated_at FROM user_settings WHERE user_id = ?'
  ).bind(userId).first<any>();

  if (!settings) {
    const now = new Date().toISOString();
    await db.prepare(
      'INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(`set_${userId}`, userId, '12h', 'dark', 1, now).run();
    settings = await db.prepare('SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at FROM user_settings WHERE user_id = ?').bind(userId).first<any>();
  }

  return c.json({ success: true, data: { user, settings } });
});

app.patch('/profile', requireAuth, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json().catch(() => ({}));
  const db = c.env.DB;
  const now = new Date().toISOString();
  
  let normalizedUsername: string | null = null;
  if (typeof body.username === 'string' && body.username.trim().length > 0) {
    normalizedUsername = body.username.trim().replace(/^@+/, '');
    if (!/^[a-zA-Z0-9._-]{2,40}$/.test(normalizedUsername!)) {
      return c.json({
        success: false,
        error: 'Username must be 2–40 characters using only letters, numbers, ".", "_", or "-".'
      }, 400);
    }
    const existing = await db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
      .bind(normalizedUsername, userId)
      .first<any>();
    if (existing) {
      return c.json({
        success: false,
        error: 'That username is already taken. Please choose another.'
      }, 409);
    }
  }

  if (body.name || normalizedUsername || body.email || body.image !== undefined) {
    try {
      await db.prepare('UPDATE users SET name = COALESCE(?, name), username = COALESCE(?, username), email = COALESCE(?, email), image = COALESCE(?, image), updated_at = ? WHERE id = ?').bind(body.name || null, normalizedUsername, body.email || null, body.image ?? null, now, userId).run();
    } catch {
      await db.prepare('UPDATE users SET name = COALESCE(?, name), username = COALESCE(?, username), email = COALESCE(?, email), updated_at = ? WHERE id = ?').bind(body.name || null, normalizedUsername, body.email || null, now, userId).run();
    }
    try {
      await db.prepare('UPDATE "user" SET name = COALESCE(?, name), email = COALESCE(?, email), image = COALESCE(?, image), updatedAt = ? WHERE id = ?').bind(body.name || null, body.email || null, body.image ?? null, now, userId).run();
    } catch {}
  }
  
  if (body.settings || body.auto_sync_interval || body.theme || body.notifications_enabled !== undefined || typeof body.is_public === 'boolean') {
    const s = body.settings || body;
    const isPublicInt = typeof s.is_public === 'boolean' ? (s.is_public ? 1 : 0) : null;
    await db.prepare(
      `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, is_public, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?) 
       ON CONFLICT(user_id) DO UPDATE SET 
       auto_sync_interval = COALESCE(excluded.auto_sync_interval, user_settings.auto_sync_interval), 
       theme = COALESCE(excluded.theme, user_settings.theme), 
       notifications_enabled = COALESCE(excluded.notifications_enabled, user_settings.notifications_enabled),
       is_public = COALESCE(excluded.is_public, user_settings.is_public),
       updated_at = excluded.updated_at`
    ).bind(crypto.randomUUID(), userId, s.auto_sync_interval || '12h', s.theme || 'dark', s.notifications_enabled !== undefined ? s.notifications_enabled : 1, isPublicInt ?? 1, now).run();
  }
  
  let updatedUser = await db.prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?').bind(userId).first<any>();
  const updatedLegacy = await db.prepare('SELECT id, name, username, email, created_at, updated_at FROM users WHERE id = ?').bind(userId).first<any>();
  if (!updatedUser) {
    updatedUser = updatedLegacy;
  } else if (updatedLegacy) {
    updatedUser.username = updatedLegacy.username ?? null;
  }
  const updatedSettings = await db.prepare('SELECT id, user_id, auto_sync_interval, theme, notifications_enabled, is_public, updated_at FROM user_settings WHERE user_id = ?').bind(userId).first<any>();

  return c.json({ success: true, data: { user: updatedUser, settings: updatedSettings } });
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

app.get('/public/profile/:handle', async (c) => {
  const rawHandle = String(c.req.param('handle') || '').replace(/^@+/, '').trim().toLowerCase();
  if (!rawHandle) {
    return c.json({ success: false, error: 'Profile handle is required' }, 400);
  }

  const db = c.env.DB;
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
    const authRes = await db
      .prepare('SELECT id, name, email, image, createdAt as created_at, updatedAt as updated_at FROM "user"')
      .all<any>();
    if (authRes?.results) candidates.push(...authRes.results);
  } catch {}

  try {
    const appRes = await db
      .prepare(
        `SELECT id, name, username, email, headline, bio, location, website,
                profession, organization, industry, interests, image, avatar_url,
                is_public, created_at, updated_at
         FROM users`
      )
      .all<any>();
    if (appRes?.results) {
      for (const appUser of appRes.results) {
        const existing = candidates.find((u) => u.id === appUser.id);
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
    }
  } catch {}

  const matched = candidates.find(
    (u) =>
      (u.username && u.username.toLowerCase() === rawHandle) ||
      deriveUserHandle(u) === rawHandle ||
      u.id.toLowerCase() === rawHandle
  );

  if (!matched) {
    return c.json({ success: false, error: 'Public profile not found' }, 404);
  }

  let isPublic = matched.is_public !== 0;
  let showCodingStats = true;
  let showActivityHistory = true;
  let showSocialLinks = true;
  let showProfessionalInfo = true;
  let showEducation = true;

  try {
    const settings = await db
      .prepare(
        `SELECT is_public, show_coding_stats, show_activity_history,
                show_social_links, show_professional_info, show_education
         FROM user_settings WHERE user_id = ?`
      )
      .bind(matched.id)
      .first<any>();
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
    return c.json({ success: false, error: 'This profile is private' }, 403);
  }

  const period = c.req.query('period') || '30d';
  const platformFilter = c.req.query('platform') || undefined;

  const platformService = new PlatformService(db);
  const analyticsService = new AnalyticsService(db);

  const [platforms, overview, activityData, difficultyData, topicsData, chartData, contests, eduRes, socRes] = await Promise.all([
    showCodingStats ? platformService.getPlatformAccountsWithStats(matched.id) : Promise.resolve([]),
    showCodingStats
      ? analyticsService.getDashboardOverview(matched.id)
      : Promise.resolve({ total_solved: 0, easy_solved: 0, medium_solved: 0, hard_solved: 0, current_streak: 0, longest_streak: 0, active_days: 0, platforms_connected: 0 }),
    showActivityHistory ? analyticsService.getCodingActivity(matched.id, platformFilter) : Promise.resolve([]),
    showCodingStats ? analyticsService.getDifficultyDistribution(matched.id) : Promise.resolve({ easy: 0, medium: 0, hard: 0 }),
    showCodingStats ? analyticsService.getTopicDistribution(matched.id) : Promise.resolve([]),
    showActivityHistory ? analyticsService.getProblemsSolvedHistory(matched.id, period) : Promise.resolve([]),
    showCodingStats ? analyticsService.getContests(matched.id) : Promise.resolve([]),
    showEducation
      ? db.prepare('SELECT id, education_level, degree, field_of_study, institution, graduation_year FROM user_education WHERE user_id = ?').bind(matched.id).all()
      : Promise.resolve({ results: [] }),
    showSocialLinks
      ? db.prepare('SELECT id, platform, label, url FROM user_social_links WHERE user_id = ? ORDER BY display_order ASC').bind(matched.id).all()
      : Promise.resolve({ results: [] })
  ]);

  let parsedInterests: string[] = [];
  if (showProfessionalInfo && matched.interests) {
    try {
      const arr = JSON.parse(matched.interests);
      if (Array.isArray(arr)) parsedInterests = arr;
    } catch {}
  }

  return c.json({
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
      education: eduRes.results || [],
      social_links: socRes.results || [],
      platforms,
      overview,
      activityData,
      difficultyData,
      topicsData,
      chartData,
      contests
    }
  });
});

app.get('/platforms', async (c) => {
  const userId = c.get('userId');
  const platformService = new PlatformService(c.env.DB);
  const data = await platformService.getPlatformAccountsWithStats(userId);
  return c.json({ success: true, data });
});

app.post('/platforms/connect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    const rawInput = body.username || body.url || body.profileUrl || body.profile_url;
    if (!platform || !rawInput) {
      return c.json({ success: false, error: 'Platform and profile link or username are required' }, 400);
    }
    const platformService = new PlatformService(c.env.DB);
    const data = await platformService.connectPlatform(userId, platform as any, String(rawInput));
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ 
      success: false, 
      error: err.message || 'Failed to connect platform account' 
    }, 400);
  }
});

app.delete('/platforms/:platform', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.param('platform') as PlatformType;
    const platformService = new PlatformService(c.env.DB);
    await platformService.disconnectPlatform(userId, platform);
    return c.json({ success: true, data: { message: 'Disconnected successfully' } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to disconnect platform' }, 400);
  }
});

// Helper to construct VerificationService with optional external AtCoder verifier bindings
const createVerificationService = (c: any) => {
  const secret = c.env.BETTER_AUTH_SECRET || c.env.JWT_SECRET || 'codepulse_ownership_verification_default_hmac_secret_2026';
  return new VerificationService(c.env.DB, secret, {
    url: c.env.ATCODER_VERIFIER_URL,
    serviceSecret: c.env.ATCODER_VERIFIER_SERVICE_SECRET,
    signingSecret: c.env.ATCODER_VERIFIER_SIGNING_SECRET
  });
};

// Verification Handlers
const handleStartVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    const username = body.username || body.url || body.profileUrl || body.profile_url;
    if (!platform || !username) {
      return c.json({ success: false, error: 'Platform and profile link or username are required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.startVerification(userId, platform, String(username));
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleConfirmVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.confirmVerification(userId, platform, body.token);
    if (!result.verified) {
      return c.json({ success: false, verified: false, error: result.message }, 400);
    }
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleGetVerificationStatus = async (c: any) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.query('platform');
    if (!platform) {
      return c.json({ success: false, error: 'Platform query parameter is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.getVerificationStatus(userId, platform as any);
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleResendVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.resendChallenge(userId, platform);
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

const handleCancelVerification = async (c: any) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const platform = body.platform;
    if (!platform) {
      return c.json({ success: false, error: 'Platform is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const cancelled = await verificationService.cancelChallenge(userId, platform);
    return c.json({ success: true, data: { cancelled } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
};

app.post('/profiles/verification/start', requireAuth, handleStartVerification);
app.post('/platforms/verification/start', requireAuth, handleStartVerification);

app.post('/profiles/verification/confirm', requireAuth, handleConfirmVerification);
app.post('/platforms/verification/confirm', requireAuth, handleConfirmVerification);

app.get('/profiles/verification/status', requireAuth, handleGetVerificationStatus);
app.get('/platforms/verification/status', requireAuth, handleGetVerificationStatus);

app.post('/profiles/verification/resend', requireAuth, handleResendVerification);
app.post('/platforms/verification/resend', requireAuth, handleResendVerification);

app.post('/profiles/verification/cancel', requireAuth, handleCancelVerification);
app.post('/platforms/verification/cancel', requireAuth, handleCancelVerification);

// AtCoder-specific route aliases
app.post('/platforms/atcoder/connect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const rawInput = body.username || body.url || body.profileUrl || body.profile_url;
    if (!rawInput) {
      return c.json({ success: false, error: 'AtCoder profile link or username is required' }, 400);
    }
    const platformService = new PlatformService(c.env.DB);
    const data = await platformService.connectPlatform(userId, 'atcoder', String(rawInput));
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to connect AtCoder account' }, 400);
  }
});

app.post('/platforms/atcoder/verification/start', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const username = body.username || body.url || body.profileUrl || body.profile_url;
    if (!username) {
      return c.json({ success: false, error: 'AtCoder profile link or username is required' }, 400);
    }
    const verificationService = createVerificationService(c);
    const result = await verificationService.startVerification(userId, 'atcoder', String(username));
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.post('/platforms/atcoder/verification/check', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const body = await c.req.json().catch(() => ({}));
    const verificationService = createVerificationService(c);
    const result = await verificationService.confirmVerification(userId, 'atcoder', body.token);
    if (!result.verified) {
      return c.json({ success: false, verified: false, error: result.message }, 400);
    }
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.get('/platforms/atcoder/verification/status', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const verificationService = createVerificationService(c);
    const result = await verificationService.getVerificationStatus(userId, 'atcoder');
    return c.json({ success: true, data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

app.delete('/platforms/atcoder/disconnect', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platformService = new PlatformService(c.env.DB);
    await platformService.disconnectPlatform(userId, 'atcoder');
    return c.json({ success: true, data: { message: 'Disconnected atcoder successfully' } });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to disconnect AtCoder' }, 400);
  }
});

app.post('/sync', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const syncService = new SyncService(c.env.DB);
    const data = await syncService.syncAll(userId);
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to sync' }, 400);
  }
});

app.post('/sync/:platform', requireAuth, async (c) => {
  try {
    const userId = c.get('userId');
    const platform = c.req.param('platform') as PlatformType;
    const syncService = new SyncService(c.env.DB);
    const data = await syncService.syncPlatform(userId, platform);
    if (!data.success) {
      return c.json({ success: false, error: data.error || 'Failed to sync platform' }, 400);
    }
    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to sync platform' }, 400);
  }
});

app.get('/stats', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getDashboardOverview(userId);
  return c.json({ success: true, data });
});

app.get('/stats/history', async (c) => {
  const userId = c.get('userId');
  const period = c.req.query('period') || '30d';
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getProblemsSolvedHistory(userId, period);
  return c.json({ success: true, data });
});

app.get('/problems', async (c) => {
  const userId = c.get('userId');
  const limit = parseInt(c.req.query('limit') || '50', 10);
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getRecentActivity(userId, limit);
  return c.json({ success: true, data });
});

app.get('/problems/atcoder-categories', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getAtCoderIndexCounts(userId);
  return c.json({ success: true, data });
});

app.get('/activity', async (c) => {
  const userId = c.get('userId');
  const platform = c.req.query('platform');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getCodingActivity(userId, platform);
  return c.json({ success: true, data });
});

app.get('/goals', async (c) => {
  const userId = c.get('userId');
  const goalService = new GoalService(c.env.DB);
  const data = await goalService.getGoals(userId);
  return c.json({ success: true, data });
});

app.post('/goals', requireAuth, async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ success: false, error: 'Authentication required' }, 401);
  const body = await c.req.json().catch(() => ({}));
  const parsed = GoalSchema.safeParse(body);
  
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid input', details: parsed.error.format() }, 400);
  }
  
  const goalService = new GoalService(c.env.DB);
  const data = await goalService.createGoal(userId, parsed.data as any);
  return c.json({ success: true, data }, 201);
});

app.delete('/goals/:id', requireAuth, async (c) => {
  const userId = c.get('userId');
  if (typeof userId !== 'string') return c.json({ success: false, error: 'Authentication required' }, 401);
  const authenticatedUserId: string = userId;
  const id = c.req.param('id');
  if (!id) return c.json({ success: false, error: 'Goal id is required' }, 400);
  const goalService = new GoalService(c.env.DB);
  await goalService.deleteGoal(authenticatedUserId, id);
  return c.json({ success: true, data: { message: 'Goal deleted' } });
});

app.get('/contests', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  const data = await analyticsService.getContests(userId);
  return c.json({ success: true, data });
});

app.get('/analytics', async (c) => {
  const userId = c.get('userId');
  const analyticsService = new AnalyticsService(c.env.DB);
  
  const [difficulty, topics, insights] = await Promise.all([
    analyticsService.getDifficultyDistribution(userId),
    analyticsService.getTopicDistribution(userId),
    analyticsService.getSmartInsights(userId)
  ]);
  
  return c.json({ 
    success: true, 
    data: { difficulty, topics, insights } 
  });
});

app.get('/sync-logs', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const { results } = await db.prepare(
    'SELECT id, user_id, platform, status, started_at, completed_at, error_message FROM sync_logs WHERE user_id = ? ORDER BY started_at DESC LIMIT 50'
  ).bind(userId).all();
  return c.json({ success: true, data: results });
});

app.route('/practice', practiceRoutes);
app.route('/leaderboard', leaderboardRoutes);
app.route('/settings', settingsRoutes);
app.route('/professor', professorRoutes);
app.route('/admin', adminRoutes);
app.route('/assignments', assignmentsRoutes);
app.route('/enrollment', enrollmentRoutes);
app.route('/campus', campusRoutes);

export default app;
