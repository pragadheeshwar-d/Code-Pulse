import { Hono, Context } from 'hono';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { requireAuth } from '../middleware/auth';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{2,40}$/;

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getSessionToken(c: Context<AppEnv>): string | null {
  const auth = c.req.header('Authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookie = c.req.header('Cookie') || '';
  const m = cookie.match(/(?:^|;\s*)better-auth\.session_token=([^;]+)/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
  return null;
}

async function ensureSettingsRows(db: D1Database, userId: string) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, is_public, updated_at)
       VALUES (?, ?, '12h', 'dark', 1, 1, ?)`
    )
    .bind(`set_${userId}`, userId, now)
    .run();
  await db
    .prepare('INSERT OR IGNORE INTO user_notification_preferences (user_id, updated_at) VALUES (?, ?)')
    .bind(userId, now)
    .run();
}

async function getMergedUser(db: D1Database, userId: string): Promise<any> {
  const appUser = await db
    .prepare(
      `SELECT id, name, username, email, headline, bio, location, website, dob, show_dob,
              profession, organization, industry, interests, country, college,
              avatar_url, image, is_public, status, created_at, updated_at
       FROM users WHERE id = ?`
    )
    .bind(userId)
    .first<any>();

  let authUser: any = null;
  try {
    authUser = await db
      .prepare('SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at FROM "user" WHERE id = ?')
      .bind(userId)
      .first<any>();
  } catch {}

  if (!appUser && !authUser) return null;

  let parsedInterests: string[] = [];
  if (appUser?.interests) {
    try {
      const arr = JSON.parse(appUser.interests);
      if (Array.isArray(arr)) parsedInterests = arr.filter((x: unknown) => typeof x === 'string');
    } catch {}
  }

  return {
    id: appUser?.id || authUser?.id,
    name: appUser?.name || authUser?.name || 'Developer',
    username: appUser?.username || null,
    email: authUser?.email || appUser?.email || '',
    email_verified: Boolean(authUser?.emailVerified ?? 1),
    bio: appUser?.bio || '',
    location: appUser?.location || '',
    website: appUser?.website || '',
    dob: appUser?.dob || '',
    show_dob: Boolean(appUser?.show_dob),
    profession: appUser?.profession || '',
    organization: appUser?.organization || '',
    industry: appUser?.industry || '',
    interests: parsedInterests,
    country: appUser?.country || '',
    college: appUser?.college || '',
    image: appUser?.avatar_url || appUser?.image || authUser?.image || null,
    created_at: appUser?.created_at || authUser?.created_at || new Date().toISOString(),
    updated_at: appUser?.updated_at || authUser?.updated_at || new Date().toISOString()
  };
}

app.get('/all', requireAuth, async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  await ensureSettingsRows(db, userId);

  const user = await getMergedUser(db, userId);
  if (!user) return c.json({ success: false, error: 'User not found' }, 404);

  const [settings, lbPrefs, eduRes, socRes, notif, pendingEmail] = await Promise.all([
    db.prepare('SELECT * FROM user_settings WHERE user_id = ?').bind(userId).first<any>(),
    db.prepare('SELECT * FROM leaderboard_preferences WHERE user_id = ?').bind(userId).first<any>(),
    db.prepare("SELECT * FROM user_education WHERE user_id = ? ORDER BY COALESCE(graduation_year, '') DESC, created_at DESC").bind(userId).all(),
    db.prepare('SELECT * FROM user_social_links WHERE user_id = ? ORDER BY display_order ASC, created_at ASC').bind(userId).all(),
    db.prepare('SELECT * FROM user_notification_preferences WHERE user_id = ?').bind(userId).first<any>(),
    db.prepare('SELECT id, new_email, expires_at, created_at FROM email_change_requests WHERE user_id = ? AND verified_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1')
      .bind(userId, new Date().toISOString())
      .first<any>()
  ]);

  return c.json({
    success: true,
    data: {
      personal: {
        id: user.id,
        name: user.name,
        username: user.username,
        bio: user.bio,
        location: user.location,
        website: user.website,
        dob: user.dob,
        show_dob: user.show_dob,
        image: user.image,
        email: user.email,
        email_verified: user.email_verified,
        created_at: user.created_at
      },
      professional: {
        profession: user.profession,
        organization: user.organization,
        industry: user.industry,
        interests: user.interests
      },
      education: eduRes.results || [],
      social_links: socRes.results || [],
      account: {
        id: user.id,
        email: user.email,
        email_verified: user.email_verified,
        created_at: user.created_at,
        pending_email_change: pendingEmail || null
      },
      visibility: {
        is_public: settings?.is_public !== 0,
        leaderboard_visibility: (lbPrefs?.visibility || 'public') as 'public' | 'private',
        show_in_global: lbPrefs ? lbPrefs.show_in_global !== 0 : true,
        show_in_college: lbPrefs ? lbPrefs.show_in_college !== 0 : true,
        show_coding_stats: settings?.show_coding_stats !== 0,
        show_activity_history: settings?.show_activity_history !== 0,
        show_social_links: settings?.show_social_links !== 0,
        show_professional_info: settings?.show_professional_info !== 0,
        show_education: settings?.show_education !== 0,
        country: user.country,
        college: user.college
      },
      notifications: {
        email_daily_reminder: Boolean(notif?.email_daily_reminder),
        email_weekly_report: notif?.email_weekly_report !== 0,
        email_streak_milestone: notif?.email_streak_milestone !== 0,
        email_leaderboard_update: notif?.email_leaderboard_update !== 0,
        email_platform_sync: Boolean(notif?.email_platform_sync),
        email_product_announcements: notif?.email_product_announcements !== 0,
        inapp_daily_reminder: notif?.inapp_daily_reminder !== 0,
        inapp_weekly_report: notif?.inapp_weekly_report !== 0,
        inapp_streak_milestone: notif?.inapp_streak_milestone !== 0,
        inapp_leaderboard_update: notif?.inapp_leaderboard_update !== 0,
        inapp_platform_sync: notif?.inapp_platform_sync !== 0,
        inapp_product_announcements: notif?.inapp_product_announcements !== 0
      }
    }
  });
});

app.get('/username/check', requireAuth, async (c) => {
  const userId = c.get('userId');
  const raw = String(c.req.query('username') || '').trim().replace(/^@+/, '');
  if (!raw || !USERNAME_REGEX.test(raw)) {
    return c.json({
      success: true,
      data: { available: false, username: raw, reason: 'Use 2–40 characters: letters, numbers, ".", "_", or "-".' }
    });
  }
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').bind(raw, userId).first();
  return c.json({
    success: true,
    data: { available: !existing, username: raw, reason: existing ? 'Username is already taken.' : 'Username is available.' }
  });
});

const personalSchema = z.object({
  name: z.string().trim().min(1).max(100),
  username: z.string().trim().max(40).optional().nullable(),
  bio: z.string().max(300).optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  website: z.string().max(300).optional().nullable(),
  dob: z.string().max(20).optional().nullable(),
  show_dob: z.boolean().optional()
});

app.patch('/personal', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = personalSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid personal info' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const d = parsed.data;
  const now = new Date().toISOString();

  let cleanUsername: string | null = null;
  if (d.username && d.username.trim().length > 0) {
    cleanUsername = d.username.trim().replace(/^@+/, '');
    if (!USERNAME_REGEX.test(cleanUsername)) {
      return c.json({ success: false, error: 'Invalid username format (2–40 chars).' }, 400);
    }
    const taken = await db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?').bind(cleanUsername, userId).first();
    if (taken) return c.json({ success: false, error: 'Username is already taken.' }, 409);
  }

  const cleanWebsite = (d.website || '').trim();
  if (cleanWebsite && !isValidHttpUrl(cleanWebsite)) {
    return c.json({ success: false, error: 'Website must be a valid http:// or https:// URL.' }, 400);
  }

  const cleanDob = (d.dob || '').trim();
  if (cleanDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
    return c.json({ success: false, error: 'Date of birth must be YYYY-MM-DD.' }, 400);
  }

  await db
    .prepare(
      `UPDATE users
       SET name = ?, username = COALESCE(?, username), bio = ?, location = ?, website = ?, dob = ?, show_dob = COALESCE(?, show_dob), updated_at = ?
       WHERE id = ?`
    )
    .bind(
      d.name.trim(),
      cleanUsername,
      (d.bio || '').trim(),
      (d.location || '').trim(),
      cleanWebsite,
      cleanDob,
      typeof d.show_dob === 'boolean' ? (d.show_dob ? 1 : 0) : null,
      now,
      userId
    )
    .run();

  try {
    await db.prepare('UPDATE "user" SET name = ?, updatedAt = ? WHERE id = ?').bind(d.name.trim(), now, userId).run();
  } catch {}

  return c.json({ success: true, data: await getMergedUser(db, userId) });
});

app.post('/photo', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const imageData = String(body?.image || '').trim();
  const match = imageData.match(ALLOWED_IMAGE_MIME);
  if (!match) return c.json({ success: false, error: 'Only PNG, JPG, and WebP images are supported.' }, 400);

  const estimatedBytes = Math.floor((match[2].length * 3) / 4);
  if (estimatedBytes > MAX_PHOTO_BYTES) return c.json({ success: false, error: 'Profile photo must be 2 MB or smaller.' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const now = new Date().toISOString();
  await db.prepare('UPDATE users SET avatar_url = ?, image = ?, updated_at = ? WHERE id = ?').bind(imageData, imageData, now, userId).run();
  try {
    await db.prepare('UPDATE "user" SET image = ?, updatedAt = ? WHERE id = ?').bind(imageData, now, userId).run();
  } catch {}
  return c.json({ success: true, data: { image: imageData } });
});

app.delete('/photo', requireAuth, async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const now = new Date().toISOString();
  await db.prepare('UPDATE users SET avatar_url = NULL, image = NULL, updated_at = ? WHERE id = ?').bind(now, userId).run();
  try {
    await db.prepare('UPDATE "user" SET image = NULL, updatedAt = ? WHERE id = ?').bind(now, userId).run();
  } catch {}
  return c.json({ success: true, data: { image: null } });
});

const professionalSchema = z.object({
  profession: z.string().max(100).optional().nullable(),
  organization: z.string().max(120).optional().nullable(),
  industry: z.string().max(100).optional().nullable(),
  interests: z.array(z.string().trim().min(1).max(50)).max(20).optional()
});

app.patch('/professional', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = professionalSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid professional info' }, 400);

  const userId = c.get('userId');
  const d = parsed.data;
  const now = new Date().toISOString();
  const uniqueInterests = Array.from(new Set((d.interests || []).map((s) => s.trim()).filter(Boolean)));

  await c.env.DB.prepare('UPDATE users SET profession = ?, organization = ?, industry = ?, interests = ?, updated_at = ? WHERE id = ?')
    .bind((d.profession || '').trim(), (d.organization || '').trim(), (d.industry || '').trim(), JSON.stringify(uniqueInterests), now, userId)
    .run();

  return c.json({
    success: true,
    data: {
      profession: (d.profession || '').trim(),
      organization: (d.organization || '').trim(),
      industry: (d.industry || '').trim(),
      interests: uniqueInterests
    }
  });
});

const educationSchema = z.object({
  education_level: z.string().max(80).optional().nullable(),
  degree: z.string().max(120).optional().nullable(),
  field_of_study: z.string().max(120).optional().nullable(),
  institution: z.string().max(160).optional().nullable(),
  graduation_year: z.string().max(10).optional().nullable()
});

app.post('/education', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = educationSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid education entry' }, 400);
  const d = parsed.data;
  if (!d.education_level && !d.degree && !d.field_of_study && !d.institution && !d.graduation_year) {
    return c.json({ success: false, error: 'Provide at least one education field.' }, 400);
  }
  const userId = c.get('userId');
  const id = `edu_${randomHex(8)}`;
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO user_education (id, user_id, education_level, degree, field_of_study, institution, graduation_year, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, userId, (d.education_level || '').trim(), (d.degree || '').trim(), (d.field_of_study || '').trim(), (d.institution || '').trim(), (d.graduation_year || '').trim(), now, now)
    .run();
  const created = await c.env.DB.prepare('SELECT * FROM user_education WHERE id = ?').bind(id).first();
  return c.json({ success: true, data: created }, 201);
});

app.patch('/education/:id', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = educationSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid education entry' }, 400);
  const userId = c.get('userId');
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id FROM user_education WHERE id = ? AND user_id = ?').bind(id, userId).first();
  if (!existing) return c.json({ success: false, error: 'Education entry not found' }, 404);
  const d = parsed.data;
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE user_education SET education_level = ?, degree = ?, field_of_study = ?, institution = ?, graduation_year = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  )
    .bind((d.education_level || '').trim(), (d.degree || '').trim(), (d.field_of_study || '').trim(), (d.institution || '').trim(), (d.graduation_year || '').trim(), now, id, userId)
    .run();
  return c.json({ success: true, data: await c.env.DB.prepare('SELECT * FROM user_education WHERE id = ?').bind(id).first() });
});

app.delete('/education/:id', requireAuth, async (c) => {
  const userId = c.get('userId');
  const res = await c.env.DB.prepare('DELETE FROM user_education WHERE id = ? AND user_id = ?').bind(c.req.param('id'), userId).run();
  if (!res.meta.changes) return c.json({ success: false, error: 'Education entry not found' }, 404);
  return c.json({ success: true, data: { deleted: true } });
});

const socialLinkSchema = z.object({
  platform: z.enum(['github', 'linkedin', 'twitter', 'youtube', 'portfolio', 'website', 'custom']),
  label: z.string().max(60).optional().nullable(),
  url: z.string().trim().min(1).max(300)
});

app.post('/social-links', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = socialLinkSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid social link' }, 400);
  const d = parsed.data;
  if (!isValidHttpUrl(d.url)) return c.json({ success: false, error: 'URL must start with http:// or https://.' }, 400);
  const userId = c.get('userId');
  if (d.platform !== 'custom') {
    const dup = await c.env.DB.prepare('SELECT id FROM user_social_links WHERE user_id = ? AND platform = ?').bind(userId, d.platform).first();
    if (dup) return c.json({ success: false, error: `A ${d.platform} link already exists.` }, 409);
  }
  const id = `soc_${randomHex(8)}`;
  const now = new Date().toISOString();
  const cnt = await c.env.DB.prepare('SELECT COUNT(*) as c FROM user_social_links WHERE user_id = ?').bind(userId).first<{ c: number }>();
  await c.env.DB.prepare(
    'INSERT INTO user_social_links (id, user_id, platform, label, url, display_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, userId, d.platform, (d.label || '').trim() || null, d.url.trim(), cnt?.c || 0, now, now)
    .run();
  return c.json({ success: true, data: await c.env.DB.prepare('SELECT * FROM user_social_links WHERE id = ?').bind(id).first() }, 201);
});

app.patch('/social-links/:id', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = socialLinkSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid social link' }, 400);
  const d = parsed.data;
  if (!isValidHttpUrl(d.url)) return c.json({ success: false, error: 'URL must start with http:// or https://.' }, 400);
  const userId = c.get('userId');
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id FROM user_social_links WHERE id = ? AND user_id = ?').bind(id, userId).first();
  if (!existing) return c.json({ success: false, error: 'Social link not found' }, 404);
  if (d.platform !== 'custom') {
    const dup = await c.env.DB.prepare('SELECT id FROM user_social_links WHERE user_id = ? AND platform = ? AND id != ?').bind(userId, d.platform, id).first();
    if (dup) return c.json({ success: false, error: `Another ${d.platform} link already exists.` }, 409);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE user_social_links SET platform = ?, label = ?, url = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind(d.platform, (d.label || '').trim() || null, d.url.trim(), now, id, userId)
    .run();
  return c.json({ success: true, data: await c.env.DB.prepare('SELECT * FROM user_social_links WHERE id = ?').bind(id).first() });
});

app.delete('/social-links/:id', requireAuth, async (c) => {
  const userId = c.get('userId');
  const res = await c.env.DB.prepare('DELETE FROM user_social_links WHERE id = ? AND user_id = ?').bind(c.req.param('id'), userId).run();
  if (!res.meta.changes) return c.json({ success: false, error: 'Social link not found' }, 404);
  return c.json({ success: true, data: { deleted: true } });
});

app.post('/email/request-change', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = z.object({ new_email: z.string().trim().email() }).safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: 'Please enter a valid email address.' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const user = await getMergedUser(db, userId);
  if (!user) return c.json({ success: false, error: 'User not found' }, 404);

  const newEmail = parsed.data.new_email.toLowerCase();
  if (newEmail === (user.email || '').toLowerCase()) {
    return c.json({ success: false, error: 'New email matches your current email address.' }, 400);
  }

  const dupUsers = await db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').bind(newEmail, userId).first();
  let dupAuth: any = null;
  try {
    dupAuth = await db.prepare('SELECT id FROM "user" WHERE LOWER(email) = ? AND id != ?').bind(newEmail, userId).first();
  } catch {}
  if (dupUsers || dupAuth) return c.json({ success: false, error: 'An account with that email already exists.' }, 409);

  const token = randomHex(24);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  await db
    .prepare('INSERT INTO email_change_requests (id, user_id, current_email, new_email, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(`emc_${randomHex(8)}`, userId, user.email || '', newEmail, tokenHash, expiresAt, now.toISOString())
    .run();

  return c.json({
    success: true,
    data: {
      pending_email: newEmail,
      expires_at: expiresAt,
      message: 'Verification email requested. Your current email remains active until verified.'
    }
  });
});

app.post('/email/verify', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const token = String(body?.token || '').trim();
  if (!token) return c.json({ success: false, error: 'Verification token is required.' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const reqRow = await db
    .prepare('SELECT * FROM email_change_requests WHERE user_id = ? AND token_hash = ? AND verified_at IS NULL')
    .bind(userId, tokenHash)
    .first<any>();
  if (!reqRow) return c.json({ success: false, error: 'Invalid or already used verification token.' }, 400);
  if (reqRow.expires_at <= nowIso) return c.json({ success: false, error: 'Verification token has expired.' }, 400);

  await db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').bind(reqRow.new_email, nowIso, userId).run();
  try {
    await db.prepare('UPDATE "user" SET email = ?, "emailVerified" = 1, updatedAt = ? WHERE id = ?').bind(reqRow.new_email, nowIso, userId).run();
  } catch {}
  await db.prepare('UPDATE email_change_requests SET verified_at = ? WHERE id = ?').bind(nowIso, reqRow.id).run();

  return c.json({ success: true, data: { email: reqRow.new_email, email_verified: true } });
});

app.patch('/visibility', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    is_public: z.boolean().optional(),
    leaderboard_visibility: z.enum(['public', 'private']).optional(),
    show_in_global: z.boolean().optional(),
    show_in_college: z.boolean().optional(),
    show_coding_stats: z.boolean().optional(),
    show_activity_history: z.boolean().optional(),
    show_social_links: z.boolean().optional(),
    show_professional_info: z.boolean().optional(),
    show_education: z.boolean().optional(),
    country: z.string().max(80).optional().nullable(),
    college: z.string().max(120).optional().nullable()
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid visibility preferences' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const d = parsed.data;
  const now = new Date().toISOString();
  await ensureSettingsRows(db, userId);

  const b = (v: boolean | undefined) => (typeof v === 'boolean' ? (v ? 1 : 0) : null);

  await db
    .prepare(
      `UPDATE user_settings
       SET is_public = COALESCE(?, is_public),
           show_coding_stats = COALESCE(?, show_coding_stats),
           show_activity_history = COALESCE(?, show_activity_history),
           show_social_links = COALESCE(?, show_social_links),
           show_professional_info = COALESCE(?, show_professional_info),
           show_education = COALESCE(?, show_education),
           updated_at = ?
       WHERE user_id = ?`
    )
    .bind(b(d.is_public), b(d.show_coding_stats), b(d.show_activity_history), b(d.show_social_links), b(d.show_professional_info), b(d.show_education), now, userId)
    .run();

  if (typeof d.is_public === 'boolean' || d.country !== undefined || d.college !== undefined) {
    await db
      .prepare('UPDATE users SET is_public = COALESCE(?, is_public), country = COALESCE(?, country), college = COALESCE(?, college), updated_at = ? WHERE id = ?')
      .bind(b(d.is_public), d.country !== undefined ? (d.country || '').trim() || null : null, d.college !== undefined ? (d.college || '').trim() || null : null, now, userId)
      .run();
  }

  if (d.leaderboard_visibility || typeof d.show_in_global === 'boolean' || typeof d.show_in_college === 'boolean') {
    const existingLb = await db.prepare('SELECT * FROM leaderboard_preferences WHERE user_id = ?').bind(userId).first<any>();
    await db
      .prepare(
        `INSERT INTO leaderboard_preferences (user_id, visibility, show_in_global, show_in_college, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           visibility = excluded.visibility,
           show_in_global = excluded.show_in_global,
           show_in_college = excluded.show_in_college,
           updated_at = excluded.updated_at`
      )
      .bind(
        userId,
        d.leaderboard_visibility ?? existingLb?.visibility ?? 'public',
        typeof d.show_in_global === 'boolean' ? (d.show_in_global ? 1 : 0) : existingLb?.show_in_global ?? 1,
        typeof d.show_in_college === 'boolean' ? (d.show_in_college ? 1 : 0) : existingLb?.show_in_college ?? 1,
        now
      )
      .run();
  }

  return c.json({ success: true, data: { updated: true } });
});

app.get('/security', requireAuth, async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const currentToken = getSessionToken(c);
  const nowIso = new Date().toISOString();

  let sessions: any[] = [];
  try {
    const res = await db
      .prepare(
        `SELECT id, ipAddress, userAgent, expiresAt, createdAt, updatedAt,
                CASE WHEN token = ? THEN 1 ELSE 0 END as is_current
         FROM "session" WHERE userId = ? ORDER BY createdAt DESC LIMIT 20`
      )
      .bind(currentToken || '', userId)
      .all();
    sessions = res.results || [];
  } catch {}

  const userRow = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(userId).first<{ password_hash?: string }>();
  let accHash: string | null = null;
  try {
    const acc = await db.prepare('SELECT password FROM "account" WHERE userId = ? AND providerId = ?').bind(userId, 'credential').first<{ password?: string }>();
    accHash = acc?.password || null;
  } catch {}

  return c.json({
    success: true,
    data: {
      has_password: Boolean(userRow?.password_hash || accHash),
      two_factor_supported: false,
      active_sessions: sessions.filter((s) => s.expiresAt > nowIso),
      login_history: sessions
    }
  });
});

app.post('/security/change-password', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = z
    .object({
      current_password: z.string().optional(),
      new_password: z.string().min(8).regex(/[A-Za-z]/).regex(/[0-9]/)
    })
    .safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: 'Password must be at least 8 characters with letters and numbers.' }, 400);

  const userId = c.get('userId');
  const db = c.env.DB;
  const userRow = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(userId).first<{ password_hash?: string }>();
  let acc: { id: string; password?: string } | null = null;
  try {
    acc = await db.prepare('SELECT id, password FROM "account" WHERE userId = ? AND providerId = ?').bind(userId, 'credential').first<any>();
  } catch {}

  const existingHash = acc?.password || userRow?.password_hash || null;
  if (existingHash) {
    if (!parsed.data.current_password) return c.json({ success: false, error: 'Current password is required.' }, 400);
    const ok = await bcrypt.compare(parsed.data.current_password, existingHash);
    if (!ok) return c.json({ success: false, error: 'Current password is incorrect.' }, 401);
  }

  const newHash = await bcrypt.hash(parsed.data.new_password, 10);
  const nowIso = new Date().toISOString();
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(newHash, nowIso, userId).run();
  if (acc) {
    try {
      await db.prepare('UPDATE "account" SET password = ?, updatedAt = ? WHERE id = ?').bind(newHash, nowIso, acc.id).run();
    } catch {}
  }

  const currentToken = getSessionToken(c);
  try {
    if (currentToken) {
      await db.prepare('DELETE FROM "session" WHERE userId = ? AND token != ?').bind(userId, currentToken).run();
    } else {
      await db.prepare('DELETE FROM "session" WHERE userId = ?').bind(userId).run();
    }
  } catch {}

  return c.json({ success: true, data: { updated: true } });
});

app.delete('/security/sessions/:id', requireAuth, async (c) => {
  const userId = c.get('userId');
  const res = await c.env.DB.prepare('DELETE FROM "session" WHERE id = ? AND userId = ?').bind(c.req.param('id'), userId).run();
  if (!res.meta.changes) return c.json({ success: false, error: 'Session not found' }, 404);
  return c.json({ success: true, data: { revoked: true } });
});

app.post('/security/logout-all', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (body?.confirm !== true) return c.json({ success: false, error: 'Confirmation required.' }, 400);
  const userId = c.get('userId');
  let revoked = 0;
  try {
    const res = await c.env.DB.prepare('DELETE FROM "session" WHERE userId = ?').bind(userId).run();
    revoked = Number(res.meta.changes || 0);
  } catch {}
  return c.json({ success: true, data: { revoked_sessions: revoked } });
});

app.patch('/notifications', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const userId = c.get('userId');
  const db = c.env.DB;
  await ensureSettingsRows(db, userId);
  const b = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : null);
  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE user_notification_preferences
       SET email_daily_reminder = COALESCE(?, email_daily_reminder),
           email_weekly_report = COALESCE(?, email_weekly_report),
           email_streak_milestone = COALESCE(?, email_streak_milestone),
           email_leaderboard_update = COALESCE(?, email_leaderboard_update),
           email_platform_sync = COALESCE(?, email_platform_sync),
           email_product_announcements = COALESCE(?, email_product_announcements),
           inapp_daily_reminder = COALESCE(?, inapp_daily_reminder),
           inapp_weekly_report = COALESCE(?, inapp_weekly_report),
           inapp_streak_milestone = COALESCE(?, inapp_streak_milestone),
           inapp_leaderboard_update = COALESCE(?, inapp_leaderboard_update),
           inapp_platform_sync = COALESCE(?, inapp_platform_sync),
           inapp_product_announcements = COALESCE(?, inapp_product_announcements),
           updated_at = ?
       WHERE user_id = ?`
    )
    .bind(
      b(body.email_daily_reminder),
      b(body.email_weekly_report),
      b(body.email_streak_milestone),
      b(body.email_leaderboard_update),
      b(body.email_platform_sync),
      b(body.email_product_announcements),
      b(body.inapp_daily_reminder),
      b(body.inapp_weekly_report),
      b(body.inapp_streak_milestone),
      b(body.inapp_leaderboard_update),
      b(body.inapp_platform_sync),
      b(body.inapp_product_announcements),
      now,
      userId
    )
    .run();

  return c.json({ success: true, data: { updated: true } });
});

app.get('/export', requireAuth, async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const user = await getMergedUser(db, userId);
  if (!user) return c.json({ success: false, error: 'User not found' }, 404);

  const [edu, soc, plats, stats, act, goals, contests] = await Promise.all([
    db.prepare('SELECT * FROM user_education WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT * FROM user_social_links WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT id, platform, username, profile_url, connection_status, is_verified, verified_at, last_synced_at FROM platform_accounts WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT * FROM stat_snapshots WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 200').bind(userId).all(),
    db.prepare('SELECT * FROM activity_records WHERE user_id = ? ORDER BY activity_date DESC LIMIT 500').bind(userId).all(),
    db.prepare('SELECT * FROM goals WHERE user_id = ?').bind(userId).all(),
    db.prepare('SELECT * FROM contest_results WHERE user_id = ?').bind(userId).all()
  ]);

  return c.json({
    success: true,
    data: {
      exported_at: new Date().toISOString(),
      profile: user,
      education: edu.results || [],
      social_links: soc.results || [],
      platforms: plats.results || [],
      stats_snapshots: stats.results || [],
      activity_records: act.results || [],
      goals: goals.results || [],
      contest_results: contests.results || []
    }
  });
});

app.post('/delete-account', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (String(body?.confirmation || '').trim() !== 'DELETE') {
    return c.json({ success: false, error: 'Type DELETE to confirm account deletion.' }, 400);
  }
  const password = String(body?.password || '');
  const userId = c.get('userId');
  const db = c.env.DB;

  const userRow = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(userId).first<{ password_hash?: string }>();
  let acc: { password?: string } | null = null;
  try {
    acc = await db.prepare('SELECT password FROM "account" WHERE userId = ? AND providerId = ?').bind(userId, 'credential').first<any>();
  } catch {}
  const existingHash = acc?.password || userRow?.password_hash || null;
  if (existingHash) {
    if (!password) return c.json({ success: false, error: 'Password reauthentication is required.' }, 400);
    const ok = await bcrypt.compare(password, existingHash);
    if (!ok) return c.json({ success: false, error: 'Incorrect password.' }, 401);
  }

  try {
    await db.prepare('DELETE FROM "session" WHERE userId = ?').bind(userId).run();
    await db.prepare('DELETE FROM "account" WHERE userId = ?').bind(userId).run();
    await db.prepare('DELETE FROM "user" WHERE id = ?').bind(userId).run();
  } catch {}
  await db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();

  return c.json({ success: true, data: { deleted: true } });
});

export default app;
