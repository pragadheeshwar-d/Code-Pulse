import type { DatabaseSync } from 'node:sqlite';
import type { ReplicationEnvelope, ReplicationHandler } from '../db/replication-receiver.js';

function payloadObj(event: ReplicationEnvelope): Record<string, any> {
  if (event.payload && typeof event.payload === 'object') {
    return event.payload as Record<string, any>;
  }
  return {};
}

export function createReplicationHandlers(): Map<string, ReplicationHandler> {
  const handlers = new Map<string, ReplicationHandler>();

  // 1. User registration & profile/settings
  handlers.set('user-registration', (db: DatabaseSync, event: ReplicationEnvelope) => {
    const p = payloadObj(event);
    const now = event.committedAt || new Date().toISOString();
    const userId = String(p.userId || event.entityId);
    const email = p.email ? String(p.email) : `${userId}@replicated.local`;
    const name = p.name ? String(p.name) : 'CodePulse User';
    db.prepare(`
      INSERT INTO users (id, email, name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        email = COALESCE(excluded.email, users.email),
        name = COALESCE(excluded.name, users.name),
        updated_at = excluded.updated_at
    `).run(userId, email, name, now, now);
  });

  const handleUserSettingsDefaults: ReplicationHandler = (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      VALUES (?, ?, '12h', 'dark', 1, ?)
      ON CONFLICT(user_id) DO NOTHING
    `).run(`set_${userId}`, userId, now);
  };
  handlers.set('user-settings-defaults', handleUserSettingsDefaults);
  handlers.set('user_settings', handleUserSettingsDefaults);

  handlers.set('profile-and-settings', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    if (p.name !== undefined || p.username !== undefined || p.headline !== undefined || p.email !== undefined || p.image !== undefined) {
      db.prepare(`
        UPDATE users
        SET name = COALESCE(?, name),
            username = COALESCE(?, username),
            headline = COALESCE(?, headline),
            email = COALESCE(?, email),
            image = COALESCE(?, image),
            updated_at = ?
        WHERE id = ?
      `).run(p.name ?? null, p.username ?? null, p.headline ?? null, p.email ?? null, p.image ?? null, now, userId);
    }
    if (p.auto_sync_interval !== undefined || p.theme !== undefined || p.is_public !== undefined) {
      db.prepare(`
        UPDATE user_settings
        SET auto_sync_interval = COALESCE(?, auto_sync_interval),
            theme = COALESCE(?, theme),
            is_public = COALESCE(?, is_public),
            updated_at = ?
        WHERE user_id = ?
      `).run(p.auto_sync_interval ?? null, p.theme ?? null, p.is_public ?? null, now, userId);
    }
  });

  handlers.set('personal-settings', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      UPDATE users
      SET name = COALESCE(?, name),
          username = COALESCE(?, username),
          headline = COALESCE(?, headline),
          bio = COALESCE(?, bio),
          updated_at = ?
      WHERE id = ?
    `).run(p.name ?? null, p.username ?? null, p.headline ?? null, p.bio ?? null, now, userId);
  });

  handlers.set('auth-user-profile', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`UPDATE "user" SET name = COALESCE(?, name), updatedAt = ? WHERE id = ?`).run(p.name ?? null, now, userId);
  });

  handlers.set('profile-photo', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`UPDATE users SET image = ?, updated_at = ? WHERE id = ?`).run(p.image ?? null, now, userId);
  });

  handlers.set('auth-user-photo', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`UPDATE "user" SET image = ?, updatedAt = ? WHERE id = ?`).run(p.image ?? null, now, userId);
  });

  handlers.set('professional-settings', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`UPDATE users SET updated_at = ? WHERE id = ?`).run(now, userId);
  });

  handlers.set('user_notification_preferences', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO user_notification_preferences (id, user_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET updated_at = excluded.updated_at
    `).run(`notif_${userId}`, userId, now);
  });

  handlers.set('user_education', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    if (event.operationType === 'delete') {
      db.prepare('DELETE FROM user_education WHERE id = ? AND user_id = ?').run(event.entityId, userId);
      return;
    }
    const ed = p.education || p;
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO user_education (id, user_id, institution, degree, field_of_study, start_year, end_year, is_current, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        institution = excluded.institution,
        degree = excluded.degree,
        field_of_study = excluded.field_of_study,
        start_year = excluded.start_year,
        end_year = excluded.end_year,
        is_current = excluded.is_current,
        updated_at = excluded.updated_at
    `).run(
      event.entityId,
      userId,
      String(ed.institution || ''),
      ed.degree ?? null,
      ed.field_of_study ?? null,
      ed.start_year ?? null,
      ed.end_year ?? null,
      ed.is_current ? 1 : 0,
      now,
      now
    );
  });

  handlers.set('sync_job', (db, event) => {
    const p = payloadObj(event);
    const jobId = String(p.jobId || event.entityId || '');
    const userId = String(p.userId || '');
    if (!jobId || !userId) return;
    const now = event.committedAt || new Date().toISOString();
    db.exec(`
      CREATE TABLE IF NOT EXISTS sync_jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        requested_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        error_message TEXT
      );
      CREATE TABLE IF NOT EXISTS sync_job_platforms (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        started_at TEXT,
        completed_at TEXT,
        error_message TEXT,
        UNIQUE(job_id, platform)
      );
    `);
    db.prepare(`
      INSERT INTO sync_jobs (id, user_id, status, requested_at, attempts)
      VALUES (?, ?, 'queued', ?, 0)
      ON CONFLICT(id) DO NOTHING
    `).run(jobId, userId, now);
    const stmt = db.prepare(`
      INSERT INTO sync_job_platforms (id, job_id, platform, status)
      VALUES (?, ?, ?, 'queued')
      ON CONFLICT(job_id, platform) DO NOTHING
    `);
    for (const platform of ['leetcode', 'geeksforgeeks', 'atcoder']) {
      stmt.run(`${jobId}_${platform}`, jobId, platform);
    }
  });

  handlers.set('user_social_links', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    if (event.operationType === 'delete') {
      db.prepare('DELETE FROM user_social_links WHERE id = ? AND user_id = ?').run(event.entityId, userId);
      return;
    }
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO user_social_links (id, user_id, platform, label, url, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        platform = excluded.platform,
        label = excluded.label,
        url = excluded.url,
        updated_at = excluded.updated_at
    `).run(event.entityId, userId, String(p.platform || ''), p.label ?? null, String(p.url || ''), now, now);
  });

  handlers.set('account-and-cascade', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    db.prepare('DELETE FROM goals WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM platform_accounts WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM user_settings WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  });

  // 2. Goals
  handlers.set('goal', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    if (event.operationType === 'delete') {
      db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(event.entityId, userId);
      return;
    }
    const g = p.goal || p;
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO goals (id, user_id, title, goal_type, target, platform, start_date, end_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        goal_type = excluded.goal_type,
        target = excluded.target,
        platform = excluded.platform,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        updated_at = excluded.updated_at
    `).run(
      event.entityId,
      userId,
      String(g.title || ''),
      String(g.goal_type || 'problems'),
      Number(g.target || 0),
      g.platform ?? null,
      String(g.start_date || now),
      String(g.end_date || now),
      now,
      now
    );
  });

  handlers.set('sync_job', (db, event) => {
    const p = payloadObj(event);
    const jobId = String(p.jobId || event.entityId || '');
    const userId = String(p.userId || '');
    if (!jobId || !userId) return;
    const now = event.committedAt || new Date().toISOString();
    db.exec(`
      CREATE TABLE IF NOT EXISTS sync_jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        requested_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        error_message TEXT
      );
      CREATE TABLE IF NOT EXISTS sync_job_platforms (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        started_at TEXT,
        completed_at TEXT,
        error_message TEXT,
        UNIQUE(job_id, platform)
      );
    `);
    db.prepare(`
      INSERT INTO sync_jobs (id, user_id, status, requested_at, attempts)
      VALUES (?, ?, 'queued', ?, 0)
      ON CONFLICT(id) DO NOTHING
    `).run(jobId, userId, now);
    const stmt = db.prepare(`
      INSERT INTO sync_job_platforms (id, job_id, platform, status)
      VALUES (?, ?, ?, 'queued')
      ON CONFLICT(job_id, platform) DO NOTHING
    `);
    for (const platform of ['leetcode', 'geeksforgeeks', 'atcoder']) {
      stmt.run(`${jobId}_${platform}`, jobId, platform);
    }
  });

  // 3. Platform accounts & verification
  const handlePlatformAccount: ReplicationHandler = (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    const platform = String(p.platform || '');
    if (event.operationType === 'delete') {
      db.prepare('DELETE FROM platform_accounts WHERE user_id = ? AND platform = ?').run(userId, platform);
      return;
    }
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, connected, created_at, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(user_id, platform) DO UPDATE SET
        username = excluded.username,
        connected = 1,
        updated_at = excluded.updated_at
    `).run(event.entityId, userId, platform, String(p.username || ''), now, now);
  };
  handlers.set('platform_account', handlePlatformAccount);
  handlers.set('github-platform-account', handlePlatformAccount);

  handlers.set('verified-platform-account', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    const platform = String(p.platform || '');
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO platform_accounts (id, user_id, platform, username, connected, verification_status, verified_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 1, 'verified', ?, ?, ?)
      ON CONFLICT(user_id, platform) DO UPDATE SET
        username = excluded.username,
        connected = 1,
        verification_status = 'verified',
        verified_at = excluded.verified_at,
        updated_at = excluded.updated_at
    `).run(event.entityId, userId, platform, String(p.username || ''), now, now, now);
  });

  handlers.set('platform-account-and-data', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    const platform = String(p.platform || '');
    db.prepare('DELETE FROM stat_snapshots WHERE user_id = ? AND platform = ?').run(userId, platform);
    db.prepare('DELETE FROM activity_records WHERE user_id = ? AND platform = ?').run(userId, platform);
    db.prepare('DELETE FROM user_problems WHERE user_id = ? AND platform = ?').run(userId, platform);
    db.prepare('DELETE FROM platform_accounts WHERE user_id = ? AND platform = ?').run(userId, platform);
  });

  handlers.set('verification-challenge', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    const platform = String(p.platform || '');
    if (event.operationType === 'delete' || p.action === 'cancel') {
      db.prepare('DELETE FROM verification_challenges WHERE user_id = ? AND platform = ?').run(userId, platform);
    }
  });

  // 4. Sync logs, platform stats, solved problems
  handlers.set('sync-log', (db, event) => {
    const p = payloadObj(event);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO sync_logs (id, user_id, platform, status, error_message, started_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        error_message = excluded.error_message,
        completed_at = ?
    `).run(
      String(p.syncLogId || event.entityId),
      String(p.userId || ''),
      String(p.platform || ''),
      String(p.status || 'completed'),
      p.error ? String(p.error) : null,
      now,
      now
    );
  });

  handlers.set('sync_job', (db, event) => {
    const p = payloadObj(event);
    const jobId = String(p.jobId || event.entityId || '');
    const userId = String(p.userId || '');
    if (!jobId || !userId) return;
    const now = event.committedAt || new Date().toISOString();
    db.exec(`
      CREATE TABLE IF NOT EXISTS sync_jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        requested_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        error_message TEXT
      );
      CREATE TABLE IF NOT EXISTS sync_job_platforms (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        started_at TEXT,
        completed_at TEXT,
        error_message TEXT,
        UNIQUE(job_id, platform)
      );
    `);
    db.prepare(`
      INSERT INTO sync_jobs (id, user_id, status, requested_at, attempts)
      VALUES (?, ?, 'queued', ?, 0)
      ON CONFLICT(id) DO NOTHING
    `).run(jobId, userId, now);
    const stmt = db.prepare(`
      INSERT INTO sync_job_platforms (id, job_id, platform, status)
      VALUES (?, ?, ?, 'queued')
      ON CONFLICT(job_id, platform) DO NOTHING
    `);
    for (const platform of ['leetcode', 'geeksforgeeks', 'atcoder']) {
      stmt.run(`${jobId}_${platform}`, jobId, platform);
    }
  });

  handlers.set('platform-sync-state', (db, event) => {
    const p = payloadObj(event);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      UPDATE platform_accounts
      SET sync_status = ?, last_error = ?, updated_at = ?
      WHERE user_id = ? AND platform = ?
    `).run(String(p.status || 'idle'), p.error ? String(p.error) : null, now, String(p.userId || ''), String(p.platform || ''));
  });

  handlers.set('platform-sync-batch', (db, event) => {
    const p = payloadObj(event);
    const now = event.committedAt || new Date().toISOString();
    if (p.userId && p.platform) {
      db.prepare(`UPDATE platform_accounts SET sync_status = 'completed', last_synced_at = ?, updated_at = ? WHERE user_id = ? AND platform = ?`).run(
        now,
        now,
        String(p.userId),
        String(p.platform)
      );
    }
  });

  // 5. Leaderboard & follows
  handlers.set('leaderboard-score', (db, event) => {
    const p = payloadObj(event);
    const now = event.committedAt || new Date().toISOString();
    if (p.userId) {
      db.prepare(`
        INSERT INTO leaderboard_scores (id, user_id, total_score, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET total_score = excluded.total_score, updated_at = excluded.updated_at
      `).run(event.entityId, String(p.userId), Number(p.totalScore || 0), now);
    }
  });

  handlers.set('leaderboard-recalculation', (_db, _event) => {
    // Deterministic marker; scores are replicated via leaderboard-score or snapshot
  });

  handlers.set('leaderboard-follow', (db, event) => {
    const p = payloadObj(event);
    const followerId = String(p.followerId || p.userId || '');
    const followingId = String(p.followingId || p.targetUserId || '');
    if (event.operationType === 'delete') {
      db.prepare('DELETE FROM leaderboard_follows WHERE follower_id = ? AND following_id = ?').run(followerId, followingId);
      return;
    }
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO leaderboard_follows (id, follower_id, following_id, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(follower_id, following_id) DO NOTHING
    `).run(event.entityId, followerId, followingId, now);
  });

  handlers.set('leaderboard-preferences', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO leaderboard_preferences (id, user_id, is_opted_in, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET is_opted_in = excluded.is_opted_in, updated_at = excluded.updated_at
    `).run(`lbpref_${userId}`, userId, p.isOptedIn === false ? 0 : 1, now);
  });

  // 6. Maintenance
  handlers.set('maintenance-sync-logs', (db, event) => {
    const p = payloadObj(event);
    if (p.cutoffIso) {
      db.prepare('DELETE FROM sync_logs WHERE started_at < ?').run(String(p.cutoffIso));
    }
  });

  handlers.set('maintenance-stat-snapshots', (db, event) => {
    const p = payloadObj(event);
    if (p.cutoffIso) {
      db.prepare('DELETE FROM stat_snapshots WHERE recorded_at < ?').run(String(p.cutoffIso));
    }
  });

  handlers.set('maintenance-expired-sessions', (db, event) => {
    const p = payloadObj(event);
    if (p.nowIso) {
      db.prepare('DELETE FROM "session" WHERE expiresAt < ?').run(String(p.nowIso));
    }
  });

  handlers.set('email_change_request', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || '');
    const now = event.committedAt || new Date().toISOString();
    if (p.newEmail) {
      db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(String(p.newEmail), now, userId);
    }
  });

  handlers.set('email-change-verification', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    if (p.newEmail) {
      db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(String(p.newEmail), now, userId);
      db.prepare('UPDATE "user" SET email = ?, emailVerified = 1, updatedAt = ? WHERE id = ?').run(String(p.newEmail), now, userId);
    }
  });

  handlers.set('visibility-settings', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    if (p.is_public !== undefined) {
      db.prepare('UPDATE user_settings SET is_public = ?, updated_at = ? WHERE user_id = ?').run(p.is_public ? 1 : 0, now, userId);
    }
  });

  // Security-scoped auth/session metadata handlers (never replicate raw passwords or tokens)
  const handleSessionInvalidation: ReplicationHandler = (db, event) => {
    const p = payloadObj(event);
    if (event.operationType === 'delete' && p.sessionId) {
      db.prepare('DELETE FROM "session" WHERE id = ?').run(String(p.sessionId));
    }
  };
  handlers.set('session', handleSessionInvalidation);
  handlers.set('sessions', handleSessionInvalidation);
  handlers.set('password-and-sessions', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(now, userId);
  });

  // 7. Scoped non-secret auth metadata (never replicates raw passwords or OAuth secrets)
  handlers.set('auth-user-metadata', (db, event) => {
    const p = payloadObj(event);
    const userId = String(p.userId || event.entityId);
    const now = event.committedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO "user" (id, name, email, emailVerified, image, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        emailVerified = excluded.emailVerified,
        image = excluded.image,
        updatedAt = excluded.updatedAt
    `).run(userId, String(p.name || ''), String(p.email || ''), p.emailVerified ? 1 : 0, p.image ?? null, now, now);
  });

  return handlers;
}
