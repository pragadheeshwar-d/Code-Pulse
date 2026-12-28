import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { getDb } from '../db/database.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';

export interface DomainProfileInput {
  userId: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role?: string | null;
}

export interface IdentityAuditReport {
  missingDomainProfiles: string[];
  ambiguousEmailConflicts: Array<{ email: string; authUserId: string; domainUserId: string }>;
  orphanedPlatformAccounts: number;
  orphanedInstitutionMembers: number;
}

function isSqliteTestMode(): boolean {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  return isSqliteTestFixture || (!isPostgresEnabled() && process.env.NODE_ENV !== 'production');
}

/**
 * Idempotently ensures a canonical domain profile (`users`) and default `user_settings`
 * exist for an authenticated Better Auth `"user"` identity.
 * Never merges distinct user IDs by email alone.
 */
export async function ensureDomainUserProfile(input: DomainProfileInput): Promise<void> {
  const userId = input.userId?.trim();
  if (!userId) {
    throw new Error('CANONICAL_USER_ID_REQUIRED');
  }
  const safeName = (input.name || 'CodePulse User').trim() || 'CodePulse User';
  const safeEmail = input.email ? input.email.trim().toLowerCase() : `${userId}@codepulse.local`;
  const safeRole = input.role || 'student';
  const nowIso = new Date().toISOString();

  if (isSqliteTestMode()) {
    const db = getDb();
    const byId = db.prepare('SELECT id FROM users WHERE id = ?').get(userId) as { id: string } | undefined;
    if (!byId && input.email) {
      const byEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(safeEmail) as
        | { id: string }
        | undefined;
      if (byEmail && byEmail.id !== userId) {
        throw new Error(`AMBIGUOUS_IDENTITY_CONFLICT: email ${safeEmail} already belongs to user ${byEmail.id}`);
      }
    }
    db.prepare(
      `INSERT OR IGNORE INTO users (id, name, email, password_hash, image, role, created_at, updated_at)
       VALUES (?, ?, ?, '', ?, ?, ?, ?)`
    ).run(userId, safeName, safeEmail, input.image || null, safeRole, nowIso, nowIso);
    db.prepare(
      `INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
       VALUES (?, ?, '12h', 'dark', 1, ?)`
    ).run(`set_${userId}`, userId, nowIso);
    return;
  }

  await withAuthoritativeTransaction(
    {
      operationType: 'insert',
      entityType: 'domain-user-profile',
      entityId: userId,
      payload: { userId, email: safeEmail },
      schemaVersion: 1
    },
    async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`identity:${userId}`]);

      const byId = await client.query<{ id: string }>('SELECT id FROM users WHERE id = $1', [userId]);
      if (byId.rowCount === 0 && input.email) {
        const byEmail = await client.query<{ id: string }>(
          'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
          [safeEmail]
        );
        if (byEmail.rows[0] && byEmail.rows[0].id !== userId) {
          throw new Error(`AMBIGUOUS_IDENTITY_CONFLICT: email ${safeEmail} already belongs to user ${byEmail.rows[0].id}`);
        }
      }

      await client.query(
        `INSERT INTO users (id, name, email, password_hash, image, role, created_at, updated_at)
         VALUES ($1, $2, $3, '', $4, $5, $6, $6)
         ON CONFLICT (id) DO NOTHING`,
        [userId, safeName, safeEmail, input.image || null, safeRole, nowIso]
      );

      // Link auth_user_id if column exists (added in migration 014)
      await client
        .query(`UPDATE users SET auth_user_id = COALESCE(auth_user_id, $1) WHERE id = $1`, [userId])
        .catch(() => {});

      await client.query(
        `INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
         VALUES ($1, $2, '12h', 'dark', 1, $3)
         ON CONFLICT (user_id) DO NOTHING`,
        [`set_${userId}`, userId, nowIso]
      );
    },
    () => {}
  );
}

export async function syncDomainUserUpdate(input: DomainProfileInput): Promise<void> {
  const userId = input.userId?.trim();
  if (!userId) return;
  const nowIso = new Date().toISOString();

  if (isSqliteTestMode()) {
    const db = getDb();
    db.prepare(
      `UPDATE users
       SET name = COALESCE(?, name),
           email = COALESCE(?, email),
           image = COALESCE(?, image),
           updated_at = ?
       WHERE id = ?`
    ).run(input.name ?? null, input.email ?? null, input.image ?? null, nowIso, userId);
    return;
  }

  await postgresAdapter.query(
    `UPDATE users
     SET name = COALESCE($2, name),
         email = COALESCE($3, email),
         image = COALESCE($4, image),
         updated_at = $5
     WHERE id = $1`,
    [userId, input.name ?? null, input.email ?? null, input.image ?? null, nowIso]
  );
}

export async function auditIdentityConsistency(): Promise<IdentityAuditReport> {
  if (!isPostgresEnabled()) {
    return {
      missingDomainProfiles: [],
      ambiguousEmailConflicts: [],
      orphanedPlatformAccounts: 0,
      orphanedInstitutionMembers: 0
    };
  }

  const missingRes = await postgresAdapter.query<{ id: string }>(
    `SELECT ba.id
     FROM "user" ba
     LEFT JOIN users u ON u.id = ba.id
     WHERE u.id IS NULL`
  );

  const conflictRes = await postgresAdapter.query<{ email: string; auth_user_id: string; domain_user_id: string }>(
    `SELECT ba.email, ba.id AS auth_user_id, u.id AS domain_user_id
     FROM "user" ba
     JOIN users u ON LOWER(u.email) = LOWER(ba.email)
     WHERE u.id <> ba.id`
  );

  const orphanPa = await postgresAdapter.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c
     FROM platform_accounts pa
     LEFT JOIN users u ON u.id = pa.user_id
     WHERE u.id IS NULL`
  );

  const orphanIm = await postgresAdapter.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c
     FROM institution_members im
     LEFT JOIN users u ON u.id = im.user_id
     WHERE u.id IS NULL`
  );

  return {
    missingDomainProfiles: missingRes.rows.map((r) => r.id),
    ambiguousEmailConflicts: conflictRes.rows.map((r) => ({
      email: r.email,
      authUserId: r.auth_user_id,
      domainUserId: r.domain_user_id
    })),
    orphanedPlatformAccounts: orphanPa.rows[0]?.c || 0,
    orphanedInstitutionMembers: orphanIm.rows[0]?.c || 0
  };
}
