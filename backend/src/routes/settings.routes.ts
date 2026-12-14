import express, { Router, Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.middleware.js';
import { sendEmailChangeSecurityNotice, sendEmailChangeVerification } from '../email/brevo.js';
import { LeaderboardService } from '../services/leaderboard.service.js';

const router = Router();
const leaderboardService = new LeaderboardService();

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

function getUserId(req: Request): string {
  return (req as AuthenticatedRequest).userId!;
}

function getSessionTokenFromReq(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)better-auth\.session_token=([^;]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return null;
}

async function ensureUserSettingsRow(userId: string) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
  if (!existing) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, is_public, updated_at)
      VALUES (?, ?, '12h', 'dark', 1, 1, ?)
    `).run(`set_${userId}`, userId, now);
  }
}

async function ensureNotificationRow(userId: string) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM user_notification_preferences WHERE user_id = ?').get(userId);
  if (!existing) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO user_notification_preferences (user_id, updated_at)
      VALUES (?, ?)
    `).run(userId, now);
  }
}

function getMergedUser(userId: string): any {
  const db = getDb();
  const appUser = db.prepare(`
    SELECT id, name, username, email, headline, bio, location, website, dob, show_dob,
           profession, organization, industry, interests, country, college,
           avatar_url, image, is_public, status, created_at, updated_at
    FROM users WHERE id = ?
  `).get(userId) as any;

  let authUser: any = null;
  try {
    authUser = db.prepare(`
      SELECT id, name, email, "emailVerified", image, createdAt as created_at, updatedAt as updated_at
      FROM "user" WHERE id = ?
    `).get(userId) as any;
  } catch {}

  if (!appUser && !authUser) return null;

  let parsedInterests: string[] = [];
  if (appUser?.interests) {
    try {
      const arr = JSON.parse(appUser.interests);
      if (Array.isArray(arr)) parsedInterests = arr.filter((x) => typeof x === 'string');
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

/**
 * GET /api/settings/all
 */
router.get('/all', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const db = getDb();
    await ensureUserSettingsRow(userId);
    await ensureNotificationRow(userId);

    const user = getMergedUser(userId);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as any;
    const lbPrefs = db.prepare('SELECT * FROM leaderboard_preferences WHERE user_id = ?').get(userId) as any;
    const education = db
      .prepare("SELECT * FROM user_education WHERE user_id = ? ORDER BY COALESCE(graduation_year, '') DESC, created_at DESC")
      .all(userId);
    const socialLinks = db
      .prepare('SELECT * FROM user_social_links WHERE user_id = ? ORDER BY display_order ASC, created_at ASC')
      .all(userId);
    const notif = db.prepare('SELECT * FROM user_notification_preferences WHERE user_id = ?').get(userId) as any;
    const pendingEmail = db.prepare(`
      SELECT id, new_email, expires_at, created_at
      FROM email_change_requests
      WHERE user_id = ? AND verified_at IS NULL AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1
    `).get(userId, new Date().toISOString());

    res.json({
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
        education,
        social_links: socialLinks,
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Failed to load settings' });
  }
});

/**
 * GET /api/settings/username/check?username=...
 */
router.get('/username/check', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const raw = String(req.query.username || '').trim().replace(/^@+/, '');

  if (!raw || !USERNAME_REGEX.test(raw)) {
    res.json({
      success: true,
      data: {
        available: false,
        username: raw,
        reason: 'Use 2–40 characters: letters, numbers, ".", "_", or "-".'
      }
    });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
    .get(raw, userId) as { id: string } | undefined;

  res.json({
    success: true,
    data: {
      available: !existing,
      username: raw,
      reason: existing ? 'Username is already taken.' : 'Username is available.'
    }
  });
});

const personalSchema = z.object({
  name: z.string().trim().min(1, 'Display name is required').max(100),
  username: z.string().trim().max(40).optional().nullable(),
  bio: z.string().max(300, 'Bio must be 300 characters or fewer').optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  website: z.string().max(300).optional().nullable(),
  dob: z.string().max(20).optional().nullable(),
  show_dob: z.boolean().optional()
});

/**
 * PATCH /api/settings/personal
 */
router.patch('/personal', requireAuth, async (req: Request, res: Response) => {
  const parsed = personalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid personal info' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const d = parsed.data;
  const now = new Date().toISOString();

  let cleanUsername: string | null = null;
  if (d.username && d.username.trim().length > 0) {
    cleanUsername = d.username.trim().replace(/^@+/, '');
    if (!USERNAME_REGEX.test(cleanUsername)) {
      res.status(400).json({ success: false, error: 'Invalid username format (2–40 chars: letters, numbers, ., _, -).' });
      return;
    }
    const taken = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
      .get(cleanUsername, userId);
    if (taken) {
      res.status(409).json({ success: false, error: 'Username is already taken.' });
      return;
    }
  }

  const cleanWebsite = (d.website || '').trim();
  if (cleanWebsite && !isValidHttpUrl(cleanWebsite)) {
    res.status(400).json({ success: false, error: 'Website must be a valid http:// or https:// URL.' });
    return;
  }

  const cleanDob = (d.dob || '').trim();
  if (cleanDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
    res.status(400).json({ success: false, error: 'Date of birth must be in YYYY-MM-DD format.' });
    return;
  }

  db.prepare(`
    UPDATE users
    SET name = ?,
        username = COALESCE(?, username),
        bio = ?,
        location = ?,
        website = ?,
        dob = ?,
        show_dob = COALESCE(?, show_dob),
        updated_at = ?
    WHERE id = ?
  `).run(
    d.name.trim(),
    cleanUsername,
    (d.bio || '').trim(),
    (d.location || '').trim(),
    cleanWebsite,
    cleanDob,
    typeof d.show_dob === 'boolean' ? (d.show_dob ? 1 : 0) : null,
    now,
    userId
  );

  try {
    db.prepare('UPDATE "user" SET name = ?, updatedAt = ? WHERE id = ?').run(d.name.trim(), now, userId);
  } catch {}

  leaderboardService.invalidateCache();
  res.json({ success: true, data: getMergedUser(userId) });
});

/**
 * POST /api/settings/photo
 */
router.post('/photo', requireAuth, express.json({ limit: '4mb' }), (req: Request, res: Response) => {
  const userId = getUserId(req);
  const imageData = String(req.body?.image || '').trim();

  const match = imageData.match(ALLOWED_IMAGE_MIME);
  if (!match) {
    res.status(400).json({ success: false, error: 'Only PNG, JPG, and WebP images are supported.' });
    return;
  }

  const byteSize = Buffer.byteLength(match[2], 'base64');
  if (byteSize > MAX_PHOTO_BYTES) {
    res.status(400).json({ success: false, error: 'Profile photo must be 2 MB or smaller.' });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET avatar_url = ?, image = ?, updated_at = ? WHERE id = ?').run(imageData, imageData, now, userId);
  try {
    db.prepare('UPDATE "user" SET image = ?, updatedAt = ? WHERE id = ?').run(imageData, now, userId);
  } catch {}

  leaderboardService.invalidateCache();
  res.json({ success: true, data: { image: imageData } });
});

/**
 * DELETE /api/settings/photo
 */
router.delete('/photo', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET avatar_url = NULL, image = NULL, updated_at = ? WHERE id = ?').run(now, userId);
  try {
    db.prepare('UPDATE "user" SET image = NULL, updatedAt = ? WHERE id = ?').run(now, userId);
  } catch {}
  leaderboardService.invalidateCache();
  res.json({ success: true, data: { image: null } });
});

const professionalSchema = z.object({
  profession: z.string().max(100).optional().nullable(),
  organization: z.string().max(120).optional().nullable(),
  industry: z.string().max(100).optional().nullable(),
  interests: z.array(z.string().trim().min(1).max(50)).max(20).optional()
});

/**
 * PATCH /api/settings/professional
 */
router.patch('/professional', requireAuth, async (req: Request, res: Response) => {
  const parsed = professionalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid professional info' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const d = parsed.data;
  const now = new Date().toISOString();

  const uniqueInterests = Array.from(new Set((d.interests || []).map((s) => s.trim()).filter(Boolean)));

  db.prepare(`
    UPDATE users
    SET profession = ?,
        organization = ?,
        industry = ?,
        interests = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    (d.profession || '').trim(),
    (d.organization || '').trim(),
    (d.industry || '').trim(),
    JSON.stringify(uniqueInterests),
    now,
    userId
  );

  res.json({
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

/**
 * POST /api/settings/education
 */
router.post('/education', requireAuth, async (req: Request, res: Response) => {
  const parsed = educationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid education entry' });
    return;
  }

  const userId = getUserId(req);
  const d = parsed.data;
  if (!d.education_level && !d.degree && !d.field_of_study && !d.institution && !d.graduation_year) {
    res.status(400).json({ success: false, error: 'Provide at least one education field.' });
    return;
  }

  const id = `edu_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  const db = getDb();

  db.prepare(`
    INSERT INTO user_education (id, user_id, education_level, degree, field_of_study, institution, graduation_year, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    (d.education_level || '').trim(),
    (d.degree || '').trim(),
    (d.field_of_study || '').trim(),
    (d.institution || '').trim(),
    (d.graduation_year || '').trim(),
    now,
    now
  );

  const created = db.prepare('SELECT * FROM user_education WHERE id = ?').get(id);
  res.status(201).json({ success: true, data: created });
});

/**
 * PATCH /api/settings/education/:id
 */
router.patch('/education/:id', requireAuth, async (req: Request, res: Response) => {
  const parsed = educationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid education entry' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM user_education WHERE id = ? AND user_id = ?').get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ success: false, error: 'Education entry not found' });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE user_education
    SET education_level = ?,
        degree = ?,
        field_of_study = ?,
        institution = ?,
        graduation_year = ?,
        updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    (d.education_level || '').trim(),
    (d.degree || '').trim(),
    (d.field_of_study || '').trim(),
    (d.institution || '').trim(),
    (d.graduation_year || '').trim(),
    now,
    req.params.id,
    userId
  );

  const updated = db.prepare('SELECT * FROM user_education WHERE id = ?').get(req.params.id);
  res.json({ success: true, data: updated });
});

/**
 * DELETE /api/settings/education/:id
 */
router.delete('/education/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  const result = db.prepare('DELETE FROM user_education WHERE id = ? AND user_id = ?').run(req.params.id, userId);
  if (result.changes === 0) {
    res.status(404).json({ success: false, error: 'Education entry not found' });
    return;
  }
  res.json({ success: true, data: { deleted: true } });
});

const socialLinkSchema = z.object({
  platform: z.enum(['github', 'linkedin', 'twitter', 'youtube', 'portfolio', 'website', 'custom']),
  label: z.string().max(60).optional().nullable(),
  url: z.string().trim().min(1, 'URL is required').max(300)
});

/**
 * POST /api/settings/social-links
 */
router.post('/social-links', requireAuth, async (req: Request, res: Response) => {
  const parsed = socialLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid social link' });
    return;
  }

  const d = parsed.data;
  if (!isValidHttpUrl(d.url)) {
    res.status(400).json({ success: false, error: 'Social link URL must start with http:// or https://.' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();

  if (d.platform !== 'custom') {
    const dup = db
      .prepare('SELECT id FROM user_social_links WHERE user_id = ? AND platform = ?')
      .get(userId, d.platform);
    if (dup) {
      res.status(409).json({ success: false, error: `A ${d.platform} link already exists. Edit it instead.` });
      return;
    }
  }

  const id = `soc_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  const countRow = db.prepare('SELECT COUNT(*) as c FROM user_social_links WHERE user_id = ?').get(userId) as { c: number };

  db.prepare(`
    INSERT INTO user_social_links (id, user_id, platform, label, url, display_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, d.platform, (d.label || '').trim() || null, d.url.trim(), countRow?.c || 0, now, now);

  const created = db.prepare('SELECT * FROM user_social_links WHERE id = ?').get(id);
  res.status(201).json({ success: true, data: created });
});

/**
 * PATCH /api/settings/social-links/:id
 */
router.patch('/social-links/:id', requireAuth, async (req: Request, res: Response) => {
  const parsed = socialLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid social link' });
    return;
  }

  const d = parsed.data;
  if (!isValidHttpUrl(d.url)) {
    res.status(400).json({ success: false, error: 'Social link URL must start with http:// or https://.' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const existing = db.prepare('SELECT id FROM user_social_links WHERE id = ? AND user_id = ?').get(req.params.id, userId);
  if (!existing) {
    res.status(404).json({ success: false, error: 'Social link not found' });
    return;
  }

  if (d.platform !== 'custom') {
    const dup = db
      .prepare('SELECT id FROM user_social_links WHERE user_id = ? AND platform = ? AND id != ?')
      .get(userId, d.platform, req.params.id);
    if (dup) {
      res.status(409).json({ success: false, error: `Another ${d.platform} link already exists.` });
      return;
    }
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE user_social_links
    SET platform = ?, label = ?, url = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(d.platform, (d.label || '').trim() || null, d.url.trim(), now, req.params.id, userId);

  const updated = db.prepare('SELECT * FROM user_social_links WHERE id = ?').get(req.params.id);
  res.json({ success: true, data: updated });
});

/**
 * DELETE /api/settings/social-links/:id
 */
router.delete('/social-links/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  const result = db.prepare('DELETE FROM user_social_links WHERE id = ? AND user_id = ?').run(req.params.id, userId);
  if (result.changes === 0) {
    res.status(404).json({ success: false, error: 'Social link not found' });
    return;
  }
  res.json({ success: true, data: { deleted: true } });
});

const requestEmailSchema = z.object({
  new_email: z.string().trim().email('Please enter a valid email address')
});

/**
 * POST /api/settings/email/request-change
 */
router.post('/email/request-change', requireAuth, async (req: Request, res: Response) => {
  const parsed = requestEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid email address' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const user = getMergedUser(userId);
  if (!user) {
    res.status(404).json({ success: false, error: 'User not found' });
    return;
  }

  const newEmail = parsed.data.new_email.toLowerCase();
  if (newEmail === (user.email || '').toLowerCase()) {
    res.status(400).json({ success: false, error: 'New email matches your current email address.' });
    return;
  }

  const dupUsers = db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(newEmail, userId);
  let dupAuth: any = null;
  try {
    dupAuth = db.prepare('SELECT id FROM "user" WHERE LOWER(email) = ? AND id != ?').get(newEmail, userId);
  } catch {}
  if (dupUsers || dupAuth) {
    res.status(409).json({ success: false, error: 'An account with that email address already exists.' });
    return;
  }

  const token = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const id = `emc_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO email_change_requests (id, user_id, current_email, new_email, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, user.email || '', newEmail, tokenHash, expiresAt, now.toISOString());

  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  const verifyUrl = `${frontendUrl}/settings?email_token=${token}`;

  await sendEmailChangeVerification({ email: newEmail, name: user.name, url: verifyUrl });
  if (user.email) {
    await sendEmailChangeSecurityNotice({
      email: user.email,
      name: user.name,
      newEmail,
      stage: 'requested'
    });
  }

  res.json({
    success: true,
    data: {
      pending_email: newEmail,
      expires_at: expiresAt,
      message: 'Verification email sent. Your current email remains active until verified.'
    }
  });
});

/**
 * POST /api/settings/email/verify
 */
router.post('/email/verify', requireAuth, async (req: Request, res: Response) => {
  const token = String(req.body?.token || '').trim();
  if (!token) {
    res.status(400).json({ success: false, error: 'Verification token is required.' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const nowIso = new Date().toISOString();

  const reqRow = db.prepare(`
    SELECT * FROM email_change_requests
    WHERE user_id = ? AND token_hash = ? AND verified_at IS NULL
  `).get(userId, tokenHash) as any;

  if (!reqRow) {
    res.status(400).json({ success: false, error: 'Invalid or already used verification token.' });
    return;
  }
  if (reqRow.expires_at <= nowIso) {
    res.status(400).json({ success: false, error: 'Verification token has expired.' });
    return;
  }

  const dupUsers = db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(reqRow.new_email, userId);
  if (dupUsers) {
    res.status(409).json({ success: false, error: 'Email address is no longer available.' });
    return;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(reqRow.new_email, nowIso, userId);
    try {
      db.prepare('UPDATE "user" SET email = ?, "emailVerified" = 1, updatedAt = ? WHERE id = ?').run(reqRow.new_email, nowIso, userId);
    } catch {}
    db.prepare('UPDATE email_change_requests SET verified_at = ? WHERE id = ?').run(nowIso, reqRow.id);
    db.exec('COMMIT;');
  } catch (e) {
    db.exec('ROLLBACK;');
    throw e;
  }

  const user = getMergedUser(userId);
  if (reqRow.current_email) {
    await sendEmailChangeSecurityNotice({
      email: reqRow.current_email,
      name: user?.name,
      newEmail: reqRow.new_email,
      stage: 'completed'
    });
  }

  res.json({ success: true, data: { email: reqRow.new_email, email_verified: true } });
});

const visibilitySchema = z.object({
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

/**
 * PATCH /api/settings/visibility
 */
router.patch('/visibility', requireAuth, async (req: Request, res: Response) => {
  const parsed = visibilitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid visibility preferences' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const d = parsed.data;
  const now = new Date().toISOString();
  await ensureUserSettingsRow(userId);

  const boolToInt = (val: boolean | undefined): number | null =>
    typeof val === 'boolean' ? (val ? 1 : 0) : null;

  db.prepare(`
    UPDATE user_settings
    SET is_public = COALESCE(?, is_public),
        show_coding_stats = COALESCE(?, show_coding_stats),
        show_activity_history = COALESCE(?, show_activity_history),
        show_social_links = COALESCE(?, show_social_links),
        show_professional_info = COALESCE(?, show_professional_info),
        show_education = COALESCE(?, show_education),
        updated_at = ?
    WHERE user_id = ?
  `).run(
    boolToInt(d.is_public),
    boolToInt(d.show_coding_stats),
    boolToInt(d.show_activity_history),
    boolToInt(d.show_social_links),
    boolToInt(d.show_professional_info),
    boolToInt(d.show_education),
    now,
    userId
  );

  if (typeof d.is_public === 'boolean' || d.country !== undefined || d.college !== undefined) {
    db.prepare(`
      UPDATE users
      SET is_public = COALESCE(?, is_public),
          country = COALESCE(?, country),
          college = COALESCE(?, college),
          updated_at = ?
      WHERE id = ?
    `).run(
      boolToInt(d.is_public),
      d.country !== undefined ? (d.country || '').trim() || null : null,
      d.college !== undefined ? (d.college || '').trim() || null : null,
      now,
      userId
    );
  }

  if (d.leaderboard_visibility || typeof d.show_in_global === 'boolean' || typeof d.show_in_college === 'boolean') {
    const existingLb = db.prepare('SELECT * FROM leaderboard_preferences WHERE user_id = ?').get(userId) as any;
    db.prepare(`
      INSERT INTO leaderboard_preferences (user_id, visibility, show_in_global, show_in_college, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        visibility = excluded.visibility,
        show_in_global = excluded.show_in_global,
        show_in_college = excluded.show_in_college,
        updated_at = excluded.updated_at
    `).run(
      userId,
      d.leaderboard_visibility ?? existingLb?.visibility ?? 'public',
      typeof d.show_in_global === 'boolean' ? (d.show_in_global ? 1 : 0) : existingLb?.show_in_global ?? 1,
      typeof d.show_in_college === 'boolean' ? (d.show_in_college ? 1 : 0) : existingLb?.show_in_college ?? 1,
      now
    );
  }

  leaderboardService.invalidateCache();
  res.json({ success: true, data: { updated: true } });
});

/**
 * GET /api/settings/security
 */
router.get('/security', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  const currentToken = getSessionTokenFromReq(req);
  const nowIso = new Date().toISOString();

  let sessions: any[] = [];
  try {
    sessions = db
      .prepare(`
        SELECT id, ipAddress, userAgent, expiresAt, createdAt, updatedAt,
               CASE WHEN token = ? THEN 1 ELSE 0 END as is_current
        FROM "session"
        WHERE userId = ?
        ORDER BY createdAt DESC
        LIMIT 20
      `)
      .all(currentToken || '', userId) as any[];
  } catch {}

  const activeSessions = sessions.filter((s) => s.expiresAt > nowIso);

  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash?: string | null } | undefined;
  let accountPassword: string | null = null;
  try {
    const acc = db
      .prepare('SELECT password FROM "account" WHERE userId = ? AND providerId = ?')
      .get(userId, 'credential') as { password?: string | null } | undefined;
    accountPassword = acc?.password || null;
  } catch {}

  res.json({
    success: true,
    data: {
      has_password: Boolean(userRow?.password_hash || accountPassword),
      two_factor_supported: false,
      active_sessions: activeSessions,
      login_history: sessions
    }
  });
});

const changePasswordSchema = z.object({
  current_password: z.string().optional(),
  new_password: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number')
});

/**
 * POST /api/settings/security/change-password
 */
router.post('/security/change-password', requireAuth, async (req: Request, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid password' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash?: string | null } | undefined;
  let accountRow: { id: string; password?: string | null } | undefined;
  try {
    accountRow = db
      .prepare('SELECT id, password FROM "account" WHERE userId = ? AND providerId = ?')
      .get(userId, 'credential') as any;
  } catch {}

  const existingHash = accountRow?.password || userRow?.password_hash || null;
  if (existingHash) {
    if (!parsed.data.current_password) {
      res.status(400).json({ success: false, error: 'Current password is required.' });
      return;
    }
    const valid = await bcrypt.compare(parsed.data.current_password, existingHash);
    if (!valid) {
      res.status(401).json({ success: false, error: 'Current password is incorrect.' });
      return;
    }
  }

  const newHash = await bcrypt.hash(parsed.data.new_password, 10);
  const nowIso = new Date().toISOString();

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, nowIso, userId);
  try {
    if (accountRow) {
      db.prepare('UPDATE "account" SET password = ?, updatedAt = ? WHERE id = ?').run(newHash, nowIso, accountRow.id);
    }
  } catch {}

  // Revoke other active sessions while preserving current session if present
  const currentToken = getSessionTokenFromReq(req);
  let revokedOthers = 0;
  try {
    const info = currentToken
      ? db.prepare('DELETE FROM "session" WHERE userId = ? AND token != ?').run(userId, currentToken)
      : db.prepare('DELETE FROM "session" WHERE userId = ?').run(userId);
    revokedOthers = Number(info.changes || 0);
  } catch {}

  res.json({ success: true, data: { updated: true, revoked_other_sessions: revokedOthers } });
});

/**
 * DELETE /api/settings/security/sessions/:id
 */
router.delete('/security/sessions/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  try {
    const info = db.prepare('DELETE FROM "session" WHERE id = ? AND userId = ?').run(req.params.id, userId);
    if (info.changes === 0) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }
    res.json({ success: true, data: { revoked: true } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/settings/security/logout-all
 */
router.post('/security/logout-all', requireAuth, async (req: Request, res: Response) => {
  if (req.body?.confirm !== true) {
    res.status(400).json({ success: false, error: 'Confirmation is required.' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  let revoked = 0;
  try {
    const info = db.prepare('DELETE FROM "session" WHERE userId = ?').run(userId);
    revoked = Number(info.changes || 0);
  } catch {}

  res.json({ success: true, data: { revoked_sessions: revoked } });
});

const notificationsSchema = z.object({
  email_daily_reminder: z.boolean().optional(),
  email_weekly_report: z.boolean().optional(),
  email_streak_milestone: z.boolean().optional(),
  email_leaderboard_update: z.boolean().optional(),
  email_platform_sync: z.boolean().optional(),
  email_product_announcements: z.boolean().optional(),
  inapp_daily_reminder: z.boolean().optional(),
  inapp_weekly_report: z.boolean().optional(),
  inapp_streak_milestone: z.boolean().optional(),
  inapp_leaderboard_update: z.boolean().optional(),
  inapp_platform_sync: z.boolean().optional(),
  inapp_product_announcements: z.boolean().optional()
});

/**
 * PATCH /api/settings/notifications
 */
router.patch('/notifications', requireAuth, async (req: Request, res: Response) => {
  const parsed = notificationsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid notification settings' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  await ensureNotificationRow(userId);
  const d = parsed.data;
  const now = new Date().toISOString();
  const b = (v: boolean | undefined) => (typeof v === 'boolean' ? (v ? 1 : 0) : null);

  db.prepare(`
    UPDATE user_notification_preferences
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
    WHERE user_id = ?
  `).run(
    b(d.email_daily_reminder),
    b(d.email_weekly_report),
    b(d.email_streak_milestone),
    b(d.email_leaderboard_update),
    b(d.email_platform_sync),
    b(d.email_product_announcements),
    b(d.inapp_daily_reminder),
    b(d.inapp_weekly_report),
    b(d.inapp_streak_milestone),
    b(d.inapp_leaderboard_update),
    b(d.inapp_platform_sync),
    b(d.inapp_product_announcements),
    now,
    userId
  );

  res.json({ success: true, data: { updated: true } });
});

/**
 * GET /api/settings/export
 */
router.get('/export', requireAuth, async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const db = getDb();
  const user = getMergedUser(userId);
  if (!user) {
    res.status(404).json({ success: false, error: 'User not found' });
    return;
  }

  const education = db.prepare('SELECT * FROM user_education WHERE user_id = ?').all(userId);
  const socialLinks = db.prepare('SELECT * FROM user_social_links WHERE user_id = ?').all(userId);
  const platforms = db.prepare(`
    SELECT id, platform, username, profile_url, connection_status, is_verified, verified_at, last_synced_at
    FROM platform_accounts WHERE user_id = ?
  `).all(userId);
  const stats = db.prepare('SELECT * FROM stat_snapshots WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 200').all(userId);
  const activity = db.prepare('SELECT * FROM activity_records WHERE user_id = ? ORDER BY activity_date DESC LIMIT 500').all(userId);
  const goals = db.prepare('SELECT * FROM goals WHERE user_id = ?').all(userId);
  const contests = db.prepare('SELECT * FROM contest_results WHERE user_id = ?').all(userId);

  res.json({
    success: true,
    data: {
      exported_at: new Date().toISOString(),
      profile: user,
      education,
      social_links: socialLinks,
      platforms,
      stats_snapshots: stats,
      activity_records: activity,
      goals,
      contest_results: contests
    }
  });
});

/**
 * POST /api/settings/delete-account
 */
router.post('/delete-account', requireAuth, async (req: Request, res: Response) => {
  const confirmation = String(req.body?.confirmation || '').trim();
  const password = String(req.body?.password || '');

  if (confirmation !== 'DELETE') {
    res.status(400).json({ success: false, error: 'Type DELETE to confirm account deletion.' });
    return;
  }

  const userId = getUserId(req);
  const db = getDb();
  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash?: string | null } | undefined;
  let accountRow: { password?: string | null } | undefined;
  try {
    accountRow = db
      .prepare('SELECT password FROM "account" WHERE userId = ? AND providerId = ?')
      .get(userId, 'credential') as any;
  } catch {}

  const existingHash = accountRow?.password || userRow?.password_hash || null;
  if (existingHash) {
    if (!password) {
      res.status(400).json({ success: false, error: 'Password reauthentication is required to delete your account.' });
      return;
    }
    const valid = await bcrypt.compare(password, existingHash);
    if (!valid) {
      res.status(401).json({ success: false, error: 'Incorrect password.' });
      return;
    }
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    try {
      db.prepare('DELETE FROM "session" WHERE userId = ?').run(userId);
      db.prepare('DELETE FROM "account" WHERE userId = ?').run(userId);
      db.prepare('DELETE FROM "user" WHERE id = ?').run(userId);
    } catch {}
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    db.exec('COMMIT;');
  } catch (e) {
    db.exec('ROLLBACK;');
    throw e;
  }

  leaderboardService.invalidateCache();
  res.json({ success: true, data: { deleted: true } });
});

export default router;
