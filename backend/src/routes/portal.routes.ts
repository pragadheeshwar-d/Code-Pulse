import crypto from 'node:crypto';
import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { PoolClient } from 'pg';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled, withAuthoritativeTransaction } from '../db/postgres-fencing.js';
import { AuthenticatedRequest, getUserRole, requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { layeredCache } from '../cache/layered-cache.js';
import { escapeCsvCell } from '../services/evaluation.service.js';

const router = Router();

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function logAudit(
  institutionId: string | null,
  actorUserId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  if (!isPostgresEnabled()) return;
  const id = makeId('aud');
  await postgresAdapter.query(
    `INSERT INTO audit_logs (id, institution_id, actor_user_id, action, target_type, target_id, details, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
    [id, institutionId, actorUserId, action, targetType, targetId, JSON.stringify(details)]
  );
}

async function resolveAuthorizedInstitution(
  userId: string,
  explicitId?: string | null,
  client?: PoolClient
): Promise<{ ok: true; institutionId: string | null; isSuperAdmin: boolean } | { ok: false; status: number; error: string }> {
  if (!isPostgresEnabled()) {
    return { ok: true, institutionId: explicitId || null, isSuperAdmin: false };
  }
  const q = client ? client.query.bind(client) : postgresAdapter.query.bind(postgresAdapter);
  const role = await getUserRole(userId);
  const isSuperAdmin = role === 'super_admin';
  if (isSuperAdmin) {
    if (explicitId) return { ok: true, institutionId: explicitId, isSuperAdmin: true };
    const anyInst = await q<{ id: string }>(`SELECT id FROM institutions ORDER BY created_at ASC LIMIT 1`);
    return { ok: true, institutionId: anyInst.rows[0]?.id || null, isSuperAdmin: true };
  }
  const memberships = await q<{ institution_id: string }>(
    `SELECT institution_id FROM institution_members
     WHERE user_id = $1 AND role IN ('professor', 'admin') AND status = 'active'
     ORDER BY created_at ASC`,
    [userId]
  );
  const instIds = memberships.rows.map((r) => r.institution_id);
  if (instIds.length === 0) {
    return { ok: false, status: 403, error: 'Active institutional membership required.' };
  }
  if (explicitId && !instIds.includes(explicitId)) {
    return { ok: false, status: 403, error: 'Cross-institution access denied.' };
  }
  return { ok: true, institutionId: explicitId || instIds[0], isSuperAdmin: false };
}

async function getProfessorInstitutionId(userId: string, explicitId?: string): Promise<string | null> {
  const res = await resolveAuthorizedInstitution(userId, explicitId);
  return res.ok ? res.institutionId : null;
}

// ============================================================================
// SUPER ADMIN ROUTES (/api/admin/*) — Strictly requireRole('super_admin')
// ============================================================================

router.get('/admin/institutions', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await postgresAdapter.query(`
      SELECT i.*,
        (SELECT COUNT(*)::int FROM institution_members m WHERE m.institution_id = i.id AND m.role = 'professor' AND m.status = 'active') AS professor_count,
        (SELECT COUNT(*)::int FROM institution_members m WHERE m.institution_id = i.id AND m.role = 'student' AND m.status = 'active') AS student_count
      FROM institutions i
      ORDER BY i.created_at DESC
    `);
    res.json({ success: true, data: result.rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/institutions', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, code, domain, city, state, country } = req.body || {};
    if (!name || !code) {
      res.status(400).json({ success: false, error: 'name and code are required' });
      return;
    }
    const id = makeId('inst');
    const cleanCode = String(code).trim().toUpperCase();
    const inst = await withAuthoritativeTransaction(
      { operationType: 'insert', entityType: 'institution', entityId: id, payload: { name, code: cleanCode }, schemaVersion: 1 },
      async (client) => {
        const inserted = await client.query(
          `INSERT INTO institutions (id, name, code, domain, city, state, country, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
           RETURNING *`,
          [id, String(name).trim(), cleanCode, domain || null, city || null, state || null, country || null]
        );
        return inserted.rows[0];
      },
      () => ({ id, name, code: cleanCode })
    );
    await logAudit(id, req.userId!, 'CREATE_INSTITUTION', 'institution', id, { name, code: cleanCode });
    res.status(201).json({ success: true, data: inst });
  } catch (err: any) {
    const status = err?.code === '23505' ? 409 : 500;
    res.status(status).json({ success: false, error: err?.code === '23505' ? 'Institution code already exists' : err.message });
  }
});

router.get('/admin/institutions/:id', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const inst = (await postgresAdapter.query(`SELECT * FROM institutions WHERE id = $1`, [id])).rows[0];
    if (!inst) {
      res.status(404).json({ success: false, error: 'Institution not found' });
      return;
    }
    const members = await postgresAdapter.query(
      `SELECT m.*, u.name, u.email, u.username
       FROM institution_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.institution_id = $1
       ORDER BY m.created_at DESC`,
      [id]
    );
    const professors = members.rows.filter((m: any) => m.role === 'professor');
    const students = members.rows.filter((m: any) => m.role === 'student');
    res.json({ success: true, data: { institution: inst, professors, students } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/admin/institutions/:id', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const { name, code, domain, city, state, country, enrollment_mode, verified_email_domains, enrollment_enabled } = req.body || {};
    const updated = await withAuthoritativeTransaction(
      { operationType: 'update', entityType: 'institution', entityId: id, payload: req.body || {}, schemaVersion: 1 },
      async (client) => {
        const resQ = await client.query(
          `UPDATE institutions
           SET name = COALESCE($2, name),
               code = COALESCE($3, code),
               domain = COALESCE($4, domain),
               city = COALESCE($5, city),
               state = COALESCE($6, state),
               country = COALESCE($7, country),
               enrollment_mode = COALESCE($8, enrollment_mode),
               verified_email_domains = COALESCE($9, verified_email_domains),
               enrollment_enabled = COALESCE($10, enrollment_enabled),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            id,
            name ?? null,
            code ? String(code).trim().toUpperCase() : null,
            domain ?? null,
            city ?? null,
            state ?? null,
            country ?? null,
            enrollment_mode ?? null,
            verified_email_domains !== undefined
              ? (typeof verified_email_domains === 'string' ? verified_email_domains : JSON.stringify(verified_email_domains))
              : null,
            enrollment_enabled !== undefined ? (enrollment_enabled ? 1 : 0) : null
          ]
        );
        return resQ.rows[0];
      },
      () => ({ id })
    );
    if (!updated) {
      res.status(404).json({ success: false, error: 'Institution not found' });
      return;
    }
    await logAudit(id, req.userId!, 'UPDATE_INSTITUTION', 'institution', id, req.body || {});
    res.json({ success: true, data: updated });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/institutions/:id/join-code', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const days = Math.max(1, Number(req.body?.expires_in_days || 30));
    const joinCode = `CP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    const row = (
      await postgresAdapter.query(
        `UPDATE institutions SET join_code = $2, join_code_expires_at = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, joinCode, expiresAt]
      )
    ).rows[0];
    if (!row) {
      res.status(404).json({ success: false, error: 'Institution not found' });
      return;
    }
    await logAudit(id, req.userId!, 'GENERATE_JOIN_CODE', 'institution', id, { expiresAt });
    res.json({ success: true, data: { join_code: joinCode, expires_at: expiresAt, institution: row } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/institutions/:id/professors', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.id);
    const { user_id, email, employee_id, department, designation } = req.body || {};
    let targetUserId = user_id;
    if (!targetUserId && email) {
      const u = await postgresAdapter.query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [String(email).trim()]);
      targetUserId = u.rows[0]?.id;
    }
    if (!targetUserId) {
      res.status(404).json({ success: false, error: 'Target user not found' });
      return;
    }
    const memberId = makeId('mem');
    await withAuthoritativeTransaction(
      { operationType: 'insert', entityType: 'institution_member', entityId: memberId, payload: { institutionId, targetUserId, role: 'professor' }, schemaVersion: 1 },
      async (client) => {
        await client.query(`UPDATE users SET role = CASE WHEN role = 'super_admin' THEN role ELSE 'professor' END, updated_at = NOW() WHERE id = $1`, [targetUserId]);
        await client.query(
          `INSERT INTO institution_members (id, institution_id, user_id, role, employee_id, department, designation, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'professor', $4, $5, $6, 'active', NOW(), NOW())
           ON CONFLICT (institution_id, user_id)
           DO UPDATE SET role = 'professor', employee_id = COALESCE($4, institution_members.employee_id),
                         department = COALESCE($5, institution_members.department),
                         designation = COALESCE($6, institution_members.designation),
                         status = 'active', updated_at = NOW()`,
          [memberId, institutionId, targetUserId, employee_id || null, department || null, designation || 'Professor']
        );
      },
      () => ({})
    );
    await logAudit(institutionId, req.userId!, 'ASSIGN_PROFESSOR', 'user', targetUserId, { department, designation });
    res.json({ success: true, data: { institution_id: institutionId, user_id: targetUserId, role: 'professor' } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.delete('/admin/institutions/:id/professors/:userId', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.id);
    const userId = String(req.params.userId);
    await withAuthoritativeTransaction(
      { operationType: 'delete', entityType: 'institution_member', entityId: `${institutionId}:${userId}`, payload: { institutionId, userId }, schemaVersion: 1 },
      async (client) => {
        await client.query(`DELETE FROM institution_members WHERE institution_id = $1 AND user_id = $2 AND role = 'professor'`, [institutionId, userId]);
        await client.query(`UPDATE users SET role = 'student', updated_at = NOW() WHERE id = $1 AND role = 'professor'`, [userId]);
      },
      () => ({})
    );
    await logAudit(institutionId, req.userId!, 'REVOKE_PROFESSOR', 'user', userId);
    res.json({ success: true, data: { revoked: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/institutions/:id/students', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.id);
    const { user_id, email, register_number, department, academic_year, section } = req.body || {};
    let targetUserId = user_id;
    if (!targetUserId && email) {
      const u = await postgresAdapter.query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [String(email).trim()]);
      targetUserId = u.rows[0]?.id;
    }
    if (!targetUserId) {
      res.status(404).json({ success: false, error: 'Target user not found' });
      return;
    }
    const memberId = makeId('mem');
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
       ON CONFLICT (institution_id, user_id)
       DO UPDATE SET register_number = COALESCE($4, institution_members.register_number),
                     department = COALESCE($5, institution_members.department),
                     academic_year = COALESCE($6, institution_members.academic_year),
                     section = COALESCE($7, institution_members.section),
                     status = 'active', updated_at = NOW()`,
      [memberId, institutionId, targetUserId, register_number || null, department || null, academic_year || null, section || null]
    );
    await logAudit(institutionId, req.userId!, 'ASSIGN_STUDENT', 'user', targetUserId, { register_number, department });
    res.json({ success: true, data: { institution_id: institutionId, user_id: targetUserId, role: 'student' } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/users/search', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ success: true, data: [] });
      return;
    }
    const pattern = `%${q}%`;
    const rows = (
      await postgresAdapter.query(
        `SELECT id, name, email, username, role, created_at FROM users
         WHERE name ILIKE $1 OR email ILIKE $1 OR COALESCE(username, '') ILIKE $1
         ORDER BY created_at DESC LIMIT 20`,
        [pattern]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/users', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = req.query.role ? String(req.query.role) : null;
    const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: unknown[] = [];
    if (role) {
      params.push(role);
      where.push(`role = $${params.length}`);
    }
    if (search) {
      params.push(search);
      where.push(`(name ILIKE $${params.length} OR email ILIKE $${params.length} OR COALESCE(username, '') ILIKE $${params.length})`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRes = await postgresAdapter.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM users ${whereSql}`, params);
    const listRes = await postgresAdapter.query(
      `SELECT id, name, email, username, role, created_at, updated_at
       FROM users ${whereSql}
       ORDER BY created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );
    res.json({
      success: true,
      data: {
        users: listRes.rows,
        total: countRes.rows[0]?.total || 0,
        page,
        limit
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/admin/users/:id/role', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = String(req.params.id);
    const role = String(req.body?.role || '').trim();
    if (!['student', 'professor', 'admin', 'super_admin'].includes(role)) {
      res.status(400).json({ success: false, error: 'Invalid role' });
      return;
    }
    const updated = (
      await postgresAdapter.query(
        `UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1 RETURNING id, name, email, role`,
        [targetId, role]
      )
    ).rows[0];
    if (!updated) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }
    await logAudit(null, req.userId!, 'UPDATE_USER_ROLE', 'user', targetId, { role });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/audit-logs', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = req.query.institution_id ? String(req.query.institution_id) : null;
    const rows = institutionId
      ? (await postgresAdapter.query(`SELECT * FROM audit_logs WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 100`, [institutionId])).rows
      : (await postgresAdapter.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`)).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/join-requests', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = String(req.query.status || 'pending');
    const institutionId = req.query.institution_id ? String(req.query.institution_id) : null;
    const rows = institutionId
      ? (await postgresAdapter.query(
          `SELECT jr.*, u.name, u.email FROM join_requests jr JOIN users u ON u.id = jr.user_id WHERE jr.institution_id = $1 AND jr.status = $2 ORDER BY jr.created_at DESC`,
          [institutionId, status]
        )).rows
      : (await postgresAdapter.query(
          `SELECT jr.*, u.name, u.email FROM join_requests jr JOIN users u ON u.id = jr.user_id WHERE jr.status = $1 ORDER BY jr.created_at DESC`,
          [status]
        )).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/institutions/:id/join-requests/:requestId/review', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.id);
    const requestId = String(req.params.requestId);
    const { decision, reason } = req.body || {};
    if (!['approved', 'rejected'].includes(decision)) {
      res.status(400).json({ success: false, error: 'decision must be approved or rejected' });
      return;
    }
    const updated = await withAuthoritativeTransaction(
      { operationType: 'update', entityType: 'join_request', entityId: requestId, payload: { decision, reason }, schemaVersion: 1 },
      async (client) => {
        const jr = (
          await client.query(
            `UPDATE join_requests SET status = $2, reviewed_by = $3, review_reason = $4, updated_at = NOW()
             WHERE id = $1 AND institution_id = $5 RETURNING *`,
            [requestId, decision, req.userId!, reason || null, institutionId]
          )
        ).rows[0];
        if (jr && decision === 'approved') {
          await client.query(
            `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
             VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
             ON CONFLICT (institution_id, user_id) DO UPDATE SET status = 'active', updated_at = NOW()`,
            [makeId('mem'), institutionId, jr.user_id, jr.register_number, jr.department, jr.academic_year, jr.section]
          );
        }
        return jr;
      },
      () => null
    );
    if (!updated) {
      res.status(404).json({ success: false, error: 'Join request not found' });
      return;
    }
    await logAudit(institutionId, req.userId!, 'REVIEW_JOIN_REQUEST', 'join_request', requestId, { decision });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/students/:studentId/transfer', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = String(req.params.studentId);
    const { from_institution_id, to_institution_id, department, academic_year, section } = req.body || {};
    const targetInstId = to_institution_id || from_institution_id;
    await withAuthoritativeTransaction(
      { operationType: 'update', entityType: 'student_transfer', entityId: studentId, payload: req.body || {}, schemaVersion: 1 },
      async (client) => {
        if (to_institution_id && from_institution_id && to_institution_id !== from_institution_id) {
          await client.query(`DELETE FROM institution_members WHERE institution_id = $1 AND user_id = $2`, [from_institution_id, studentId]);
        }
        await client.query(
          `INSERT INTO institution_members (id, institution_id, user_id, role, department, academic_year, section, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'student', $4, $5, $6, 'active', NOW(), NOW())
           ON CONFLICT (institution_id, user_id)
           DO UPDATE SET department = COALESCE($4, institution_members.department),
                         academic_year = COALESCE($5, institution_members.academic_year),
                         section = COALESCE($6, institution_members.section),
                         updated_at = NOW()`,
          [makeId('mem'), targetInstId, studentId, department || null, academic_year || null, section || null]
        );
      },
      () => ({})
    );
    await logAudit(targetInstId, req.userId!, 'TRANSFER_STUDENT', 'user', studentId, req.body || {});
    res.json({ success: true, data: { transferred: true, student_id: studentId } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

async function buildSystemHealthPayload() {
  const [usersQ, instQ, profQ, studQ, probQ, syncJobsQ, syncLogsQ] = await Promise.all([
    postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM users`),
    postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM institutions`),
    postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM institution_members WHERE role = 'professor' AND status = 'active'`),
    postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM institution_members WHERE role = 'student' AND status = 'active'`),
    postgresAdapter.query<{ platform: string; c: number }>(`SELECT platform, COUNT(*)::int AS c FROM problems GROUP BY platform`),
    postgresAdapter.query<{ status: string; c: number }>(`SELECT status, COUNT(*)::int AS c FROM sync_jobs GROUP BY status`),
    postgresAdapter.query<{ status: string; c: number }>(`SELECT status, COUNT(*)::int AS c FROM sync_logs GROUP BY status`)
  ]);
  const totalProblems = probQ.rows.reduce((acc, r) => acc + r.c, 0);
  const completedLogs = syncLogsQ.rows.find((r) => r.status === 'completed' || r.status === 'success')?.c || 0;
  const failedLogs = syncLogsQ.rows.find((r) => r.status === 'failed')?.c || 0;
  return {
    catalog: {
      cron_schedule: 'Manual-only (Active-Standby)',
      total_problems: totalProblems,
      free_problems: totalProblems,
      success_sync_count: completedLogs,
      failed_sync_count: failedLogs,
      by_platform: probQ.rows.map((r) => ({ platform: r.platform, count: r.c })),
      sync_states: []
    },
    platform: {
      total_users: usersQ.rows[0]?.c || 0,
      total_enrolled_students: studQ.rows[0]?.c || 0,
      total_institutions: instQ.rows[0]?.c || 0,
      total_professors: profQ.rows[0]?.c || 0,
      sync_jobs_by_status: syncJobsQ.rows
    },
    runtime: {
      deploymentMode: 'active-standby',
      nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse',
      autoSyncEnabled: process.env.ENABLE_AUTO_SYNC === 'true'
    }
  };
}

router.get('/admin/system-health', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const health = await buildSystemHealthPayload();
    res.json({ success: true, data: health });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/catalog/sync', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await logAudit(null, req.userId!, 'ADMIN_CATALOG_SYNC', 'system', String(req.body?.platform || 'all'));
    const health = await buildSystemHealthPayload();
    res.json({ success: true, data: { triggered: true, platform: req.body?.platform || 'all', health } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// ADMIN / PROFESSOR PORTAL ROUTES (/api/professor/*)
// ============================================================================

router.get('/professor/overview', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const instId = authInst.institutionId;
    res.setHeader('Cache-Control', 'private, no-store');

    const { data, cacheHit } = await layeredCache.readThrough({
      resource: 'professor_summary',
      scope: 'institution',
      scopeId: instId || 'global',
      loader: async () => {
        if (instId) {
          const summaryRes = await postgresAdapter.query<{
            inst_json: any;
            total_students: number;
            total_batches: number;
            total_assignments: number;
            total_problems_solved: number;
          }>(
            `SELECT
               (SELECT row_to_json(i) FROM institutions i WHERE i.id = $1) AS inst_json,
               (SELECT COUNT(*)::int FROM institution_members WHERE institution_id = $1 AND role = 'student' AND status = 'active') AS total_students,
               (SELECT COUNT(*)::int FROM batches WHERE institution_id = $1 AND is_active = 1) AS total_batches,
               (SELECT COUNT(*)::int FROM assignments WHERE institution_id = $1) AS total_assignments,
               (SELECT COALESCE(SUM(COALESCE(ls.verified_problems_count, 0)), 0)::int
                FROM institution_members im
                LEFT JOIN leaderboard_scores ls ON ls.user_id = im.user_id
                WHERE im.institution_id = $1 AND im.role = 'student' AND im.status = 'active') AS total_problems_solved`,
            [instId]
          );
          const row = summaryRes.rows[0];
          const totalStudents = row?.total_students || 0;
          const totalSolved = row?.total_problems_solved || 0;
          return {
            institution: row?.inst_json || null,
            metrics: {
              total_students: totalStudents,
              active_students_7d: totalStudents,
              total_problems_solved: totalSolved,
              avg_problems_per_student: totalStudents > 0 ? Math.round(totalSolved / totalStudents) : 0,
              total_batches: row?.total_batches || 0,
              total_assignments: row?.total_assignments || 0
            },
            activity_trend: [],
            top_students: []
          };
        }

        const globalRes = await postgresAdapter.query<{
          total_students: number;
          total_batches: number;
          total_assignments: number;
          total_problems_solved: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM users WHERE role = 'student') AS total_students,
             (SELECT COUNT(*)::int FROM batches WHERE is_active = 1) AS total_batches,
             (SELECT COUNT(*)::int FROM assignments) AS total_assignments,
             (SELECT COALESCE(SUM(COALESCE(verified_problems_count, 0)), 0)::int FROM leaderboard_scores) AS total_problems_solved`
        );
        const row = globalRes.rows[0];
        const totalStudents = row?.total_students || 0;
        const totalSolved = row?.total_problems_solved || 0;
        return {
          institution: null,
          metrics: {
            total_students: totalStudents,
            active_students_7d: totalStudents,
            total_problems_solved: totalSolved,
            avg_problems_per_student: totalStudents > 0 ? Math.round(totalSolved / totalStudents) : 0,
            total_batches: row?.total_batches || 0,
            total_assignments: row?.total_assignments || 0
          },
          activity_trend: [],
          top_students: []
        };
      }
    });

    res.setHeader('X-Cache', cacheHit === 'miss' ? 'MISS' : `HIT-${cacheHit.toUpperCase()}`);
    res.json({ success: true, data });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/students', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requestedInstId = req.query.institution_id ? String(req.query.institution_id).trim() : null;
    const isSuperAdmin = (await getUserRole(req.userId!)) === 'super_admin';
    if (requestedInstId && !isSuperAdmin) {
      const mem = await postgresAdapter.query(
        `SELECT 1 FROM institution_members
         WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role IN ('professor', 'admin')`,
        [requestedInstId, req.userId]
      );
      if (!mem.rowCount) {
        res.status(403).json({ success: false, error: 'Cross-institution access denied.' });
        return;
      }
    }

    const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;
    const where: string[] = [`u.role = 'student'`];
    const params: unknown[] = [];
    if (requestedInstId) {
      params.push(requestedInstId);
      where.push(`EXISTS (SELECT 1 FROM institution_members im WHERE im.user_id = u.id AND im.institution_id = $${params.length} AND im.status = 'active')`);
    } else if (!isSuperAdmin) {
      params.push(req.userId);
      where.push(`EXISTS (SELECT 1 FROM institution_members im JOIN institution_members pm ON pm.institution_id = im.institution_id WHERE im.user_id = u.id AND im.status = 'active' AND pm.user_id = $${params.length} AND pm.status = 'active' AND pm.role IN ('professor', 'admin'))`);
    }
    if (search) {
      params.push(search);
      where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR COALESCE(u.username, '') ILIKE $${params.length})`);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const listRes = await postgresAdapter.query(
      `SELECT u.id, u.name, u.email, u.username, u.role, u.created_at,
              COALESCE(ls.total_score, 0) AS total_score,
              COALESCE(ls.verified_problems_count, 0) AS total_solved,
              COUNT(*) OVER()::int AS full_count
       FROM users u
       LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
       ${whereSql}
       ORDER BY total_score DESC, u.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );
    const total = listRes.rows[0]?.full_count || 0;
    const students = listRes.rows.map(({ full_count: _fc, ...rest }) => rest);
    res.json({ success: true, data: { students, total, page, limit } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/students/:studentId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const studentId = String(req.params.studentId);
    if (!authInst.isSuperAdmin) {
      const mem = await postgresAdapter.query(
        `SELECT 1 FROM institution_members WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`,
        [authInst.institutionId, studentId]
      );
      if (!mem.rowCount) {
        res.status(403).json({ success: false, error: 'Cross-institution student access denied.' });
        return;
      }
    }
    const user = (await postgresAdapter.query(`SELECT id, name, email, username, role, created_at FROM users WHERE id = $1`, [studentId])).rows[0];
    if (!user) {
      res.status(404).json({ success: false, error: 'Student not found' });
      return;
    }
    const platforms = (await postgresAdapter.query(`SELECT platform, username, is_verified, last_synced_at FROM platform_accounts WHERE user_id = $1`, [studentId])).rows;
    const problems = (await postgresAdapter.query(`SELECT COUNT(*)::int AS c FROM user_problems WHERE user_id = $1`, [studentId])).rows[0]?.c || 0;
    res.json({ success: true, data: { student: user, platforms, total_solved: problems } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/batches', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const instId = await getProfessorInstitutionId(req.userId!);
    const rows = instId
      ? (await postgresAdapter.query(`SELECT b.*, (SELECT COUNT(*)::int FROM batch_students bs WHERE bs.batch_id = b.id) AS student_count FROM batches b WHERE b.institution_id = $1 ORDER BY b.created_at DESC`, [instId])).rows
      : (await postgresAdapter.query(`SELECT b.*, (SELECT COUNT(*)::int FROM batch_students bs WHERE bs.batch_id = b.id) AS student_count FROM batches b ORDER BY b.created_at DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/batches', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, department, academic_year, section, description } = req.body || {};
    if (!name || !department || !academic_year) {
      res.status(400).json({ success: false, error: 'name, department, and academic_year are required' });
      return;
    }
    const instId = await getProfessorInstitutionId(req.userId!);
    const id = makeId('bat');
    const row = (
      await postgresAdapter.query(
        `INSERT INTO batches (id, institution_id, name, department, academic_year, section, description, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW()) RETURNING *`,
        [id, instId, name, department, academic_year, section || null, description || null, req.userId!]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/batches/:batchId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const batchId = String(req.params.batchId);
    const batch = (await postgresAdapter.query(`SELECT * FROM batches WHERE id = $1`, [batchId])).rows[0];
    if (!batch) {
      res.status(404).json({ success: false, error: 'Batch not found' });
      return;
    }
    const students = (
      await postgresAdapter.query(
        `SELECT u.id, u.name, u.email, u.username FROM batch_students bs JOIN users u ON u.id = bs.student_id WHERE bs.batch_id = $1`,
        [batchId]
      )
    ).rows;
    res.json({ success: true, data: { batch, students } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/professor/batches/:batchId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const batchId = String(req.params.batchId);
    const { name, department, academic_year, section, description, is_active } = req.body || {};
    const row = (
      await postgresAdapter.query(
        `UPDATE batches SET name = COALESCE($2, name), department = COALESCE($3, department),
         academic_year = COALESCE($4, academic_year), section = COALESCE($5, section),
         description = COALESCE($6, description), is_active = COALESCE($7, is_active), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [batchId, name ?? null, department ?? null, academic_year ?? null, section ?? null, description ?? null, is_active ?? null]
      )
    ).rows[0];
    res.json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.delete('/professor/batches/:batchId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const batchId = String(req.params.batchId);
    await postgresAdapter.query(`DELETE FROM batches WHERE id = $1`, [batchId]);
    res.json({ success: true, data: { deleted: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/batches/:batchId/students', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const batchId = String(req.params.batchId);
    const ids: string[] = Array.isArray(req.body?.student_ids) ? req.body.student_ids : [];
    for (const sid of ids) {
      await postgresAdapter.query(
        `INSERT INTO batch_students (id, batch_id, student_id) VALUES ($1, $2, $3) ON CONFLICT (batch_id, student_id) DO NOTHING`,
        [makeId('bs'), batchId, sid]
      );
    }
    res.json({ success: true, data: { added: ids.length } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.delete('/professor/batches/:batchId/students/:studentId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await postgresAdapter.query(`DELETE FROM batch_students WHERE batch_id = $1 AND student_id = $2`, [String(req.params.batchId), String(req.params.studentId)]);
    res.json({ success: true, data: { removed: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/problems/search', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const search = req.query.search ? `%${String(req.query.search).trim()}%` : null;
    const rows = search
      ? (await postgresAdapter.query(`SELECT DISTINCT ON (platform, title) id, platform, title, difficulty, problem_url FROM problems WHERE title ILIKE $1 LIMIT $2`, [search, limit])).rows
      : (await postgresAdapter.query(`SELECT DISTINCT ON (platform, title) id, platform, title, difficulty, problem_url FROM problems LIMIT $1`, [limit])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/assignments', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = (await postgresAdapter.query(`SELECT * FROM assignments ORDER BY created_at DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/assignments', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, description, batch_id, due_date, status } = req.body || {};
    if (!title) {
      res.status(400).json({ success: false, error: 'title is required' });
      return;
    }
    const instId = await getProfessorInstitutionId(req.userId!);
    const id = makeId('asgn');
    const row = (
      await postgresAdapter.query(
        `INSERT INTO assignments (id, institution_id, batch_id, title, description, due_date, status, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW()) RETURNING *`,
        [id, instId, batch_id || null, title, description || null, due_date || null, status || 'draft', req.userId!]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/assignments/:id', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const assignment = (await postgresAdapter.query(`SELECT * FROM assignments WHERE id = $1`, [id])).rows[0];
    if (!assignment) {
      res.status(404).json({ success: false, error: 'Assignment not found' });
      return;
    }
    const problems = (await postgresAdapter.query(`SELECT * FROM assignment_problems WHERE assignment_id = $1`, [id])).rows;
    res.json({ success: true, data: { assignment, problems } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/professor/assignments/:id', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const { title, description, due_date, status } = req.body || {};
    const row = (
      await postgresAdapter.query(
        `UPDATE assignments SET title = COALESCE($2, title), description = COALESCE($3, description),
         due_date = COALESCE($4, due_date), status = COALESCE($5, status), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, title ?? null, description ?? null, due_date ?? null, status ?? null]
      )
    ).rows[0];
    res.json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/assignments/:id/publish', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const row = (await postgresAdapter.query(`UPDATE assignments SET status = 'published', updated_at = NOW() WHERE id = $1 RETURNING *`, [String(req.params.id)])).rows[0];
    res.json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/assignments/:id/extend', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const row = (await postgresAdapter.query(`UPDATE assignments SET due_date = $2, updated_at = NOW() WHERE id = $1 RETURNING *`, [String(req.params.id), req.body?.due_date])).rows[0];
    res.json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/assignments/:id/cancel', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const row = (await postgresAdapter.query(`UPDATE assignments SET status = 'cancelled', updated_at = NOW() WHERE id = $1 RETURNING *`, [String(req.params.id)])).rows[0];
    res.json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/assignments/:id/sync-progress', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: { assignment_id: req.params.id, synced: true } });
});

router.get('/professor/analytics', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const byPlatform = authInst.isSuperAdmin
      ? (await postgresAdapter.query(`SELECT p.platform, COUNT(*)::int AS solved FROM user_problems up JOIN problems p ON p.id = up.problem_id GROUP BY p.platform`)).rows
      : (await postgresAdapter.query(
          `SELECT p.platform, COUNT(*)::int AS solved
           FROM user_problems up
           JOIN problems p ON p.id = up.problem_id
           JOIN institution_members im ON im.user_id = up.user_id
           WHERE im.institution_id = $1 AND im.status = 'active'
           GROUP BY p.platform`,
          [authInst.institutionId]
        )).rows;
    res.json({ success: true, data: { by_platform: byPlatform, trend: [] } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/leaderboard', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const rows = authInst.isSuperAdmin
      ? (
          await postgresAdapter.query(
            `SELECT u.id, u.name, u.username, COALESCE(ls.total_score, 0) AS total_score
             FROM users u LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
             WHERE u.role = 'student' ORDER BY total_score DESC LIMIT $1`,
            [limit]
          )
        ).rows
      : (
          await postgresAdapter.query(
            `SELECT u.id, u.name, u.username, COALESCE(ls.total_score, 0) AS total_score
             FROM users u
             JOIN institution_members im ON im.user_id = u.id
             LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
             WHERE u.role = 'student' AND im.institution_id = $1 AND im.status = 'active'
             ORDER BY total_score DESC LIMIT $2`,
            [authInst.institutionId, limit]
          )
        ).rows;
    res.json({ success: true, data: { rankings: rows } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/reports', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const rows = authInst.isSuperAdmin
      ? (
          await postgresAdapter.query(
            `SELECT u.id, u.name, u.email, COALESCE(ls.total_score, 0) AS total_score
             FROM users u LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
             WHERE u.role = 'student' ORDER BY total_score DESC LIMIT 100`
          )
        ).rows
      : (
          await postgresAdapter.query(
            `SELECT u.id, u.name, u.email, COALESCE(ls.total_score, 0) AS total_score
             FROM users u
             JOIN institution_members im ON im.user_id = u.id
             LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
             WHERE u.role = 'student' AND im.institution_id = $1 AND im.status = 'active'
             ORDER BY total_score DESC LIMIT 100`,
            [authInst.institutionId]
          )
        ).rows;
    if (req.query.format === 'csv') {
      const header = 'id,name,email,total_score';
      const lines = rows.map((r: any) =>
        [escapeCsvCell(r.id), escapeCsvCell(r.name || ''), escapeCsvCell(r.email || ''), Number(r.total_score || 0)].join(',')
      );
      res.setHeader('Content-Disposition', 'attachment; filename="codepulse-academic-report.csv"');
      res.type('text/csv; charset=utf-8').send([header, ...lines].join('\n'));
      return;
    }
    res.json({ success: true, data: { generated_at: new Date().toISOString(), rows } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/settings', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const instId = await getProfessorInstitutionId(req.userId!);
    const inst = instId ? (await postgresAdapter.query(`SELECT * FROM institutions WHERE id = $1`, [instId])).rows[0] : null;
    res.json({ success: true, data: { institution: inst } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/professor/settings', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: { updated: true, ...(req.body || {}) } });
});

router.get('/professor/users/lookup', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const email = String(req.query.email || '').trim();
    const instId = await getProfessorInstitutionId(req.userId!);
    const user = (await postgresAdapter.query(`SELECT id, name, email, username, role FROM users WHERE LOWER(email) = LOWER($1)`, [email])).rows[0];
    if (!user) {
      res.json({
        success: true,
        data: {
          exists: false,
          user: null,
          belongs_to_this_institution: false,
          belongs_to_other_institution: false,
          active_membership: null
        }
      });
      return;
    }
    const mem = (
      await postgresAdapter.query<{ institution_id: string; institution_name: string }>(
        `SELECT im.institution_id, i.name AS institution_name
         FROM institution_members im
         JOIN institutions i ON i.id = im.institution_id
         WHERE im.user_id = $1 AND im.status = 'active'
         LIMIT 1`,
        [user.id]
      )
    ).rows[0];
    const belongsThis = Boolean(mem && instId && mem.institution_id === instId);
    const belongsOther = Boolean(mem && (!instId || mem.institution_id !== instId));
    res.json({
      success: true,
      data: {
        exists: true,
        user,
        belongs_to_this_institution: belongsThis,
        belongs_to_other_institution: belongsOther,
        active_membership: mem || null
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/students/add-existing', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, register_number, department, academic_year, section } = req.body || {};
    const instId = await getProfessorInstitutionId(req.userId!);
    const user = (await postgresAdapter.query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [String(email || '').trim()])).rows[0];
    if (!user || !instId) {
      res.status(404).json({ success: false, error: 'Student or institution not found' });
      return;
    }
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
       ON CONFLICT (institution_id, user_id) DO UPDATE SET status = 'active', register_number = COALESCE(EXCLUDED.register_number, institution_members.register_number), department = COALESCE(EXCLUDED.department, institution_members.department), academic_year = COALESCE(EXCLUDED.academic_year, institution_members.academic_year), section = COALESCE(EXCLUDED.section, institution_members.section), updated_at = NOW()`,
      [makeId('mem'), instId, user.id, register_number || null, department || null, academic_year || null, section || null]
    );
    await Promise.all([
      layeredCache.bumpScopeVersion(`student:${user.id}`),
      layeredCache.bumpScopeVersion(`institution:${instId}`),
      layeredCache.bumpScopeVersion(`campus:${instId}`),
    ]);
    res.json({ success: true, data: { added: true, user_id: user.id } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/students/invite', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, register_number, department, academic_year, section, batch_id } = req.body || {};
    const instId = await getProfessorInstitutionId(req.userId!);
    const id = makeId('inv');
    const token = crypto.randomBytes(16).toString('hex');
    const row = (
      await postgresAdapter.query(
        `INSERT INTO student_invites (id, institution_id, email, register_number, department, academic_year, section, batch_id, token, status, invited_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, NOW()) RETURNING *`,
        [id, instId, email, register_number || null, department || null, academic_year || null, section || null, batch_id || null, token, req.userId!]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/invites', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const rows = authInst.isSuperAdmin
      ? (await postgresAdapter.query(`SELECT * FROM student_invites ORDER BY created_at DESC LIMIT 100`)).rows
      : (await postgresAdapter.query(`SELECT * FROM student_invites WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 100`, [authInst.institutionId])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/students/:studentId/transfer', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.body?.institution_id ? String(req.body.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const studentId = String(req.params.studentId);
    const { department, academic_year, section } = req.body || {};
    const result = await postgresAdapter.query(
      `UPDATE institution_members SET department = COALESCE($3, department), academic_year = COALESCE($4, academic_year), section = COALESCE($5, section), updated_at = NOW() WHERE user_id = $1 AND institution_id = $2`,
      [studentId, authInst.institutionId, department ?? null, academic_year ?? null, section ?? null]
    );
    if (!result.rowCount) {
      res.status(404).json({ success: false, error: 'Student not found in your institution' });
      return;
    }
    res.json({ success: true, data: { transferred: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/join-requests', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const status = String(req.query.status || 'pending');
    const rows = authInst.isSuperAdmin
      ? (await postgresAdapter.query(`SELECT jr.*, u.name, u.email FROM join_requests jr JOIN users u ON u.id = jr.user_id WHERE jr.status = $1 ORDER BY jr.created_at DESC`, [status])).rows
      : (await postgresAdapter.query(`SELECT jr.*, u.name, u.email FROM join_requests jr JOIN users u ON u.id = jr.user_id WHERE jr.institution_id = $1 AND jr.status = $2 ORDER BY jr.created_at DESC`, [authInst.institutionId, status])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/join-requests/:requestId/review', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requestId = String(req.params.requestId);
    const { decision, reason } = req.body || {};
    const outcome = await postgresAdapter.withTransaction(async (client) => {
      const jrRes = await client.query(`SELECT * FROM join_requests WHERE id = $1 FOR UPDATE`, [requestId]);
      const existing = jrRes.rows[0];
      if (!existing) return { status: 404 as const, error: 'Join request not found' };

      const authInst = await resolveAuthorizedInstitution(req.userId!, existing.institution_id, client);
      if (!authInst.ok) return { status: 403 as const, error: authInst.error };

      const jr = (
        await client.query(
          `UPDATE join_requests SET status = $2, reviewed_by = $3, review_reason = $4, updated_at = NOW() WHERE id = $1 RETURNING *`,
          [requestId, decision, req.userId!, reason || null]
        )
      ).rows[0];
      if (jr && decision === 'approved') {
        await client.query(
          `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
           ON CONFLICT (institution_id, user_id) DO UPDATE SET status = 'active', updated_at = NOW()`,
          [makeId('mem'), jr.institution_id, jr.user_id, jr.register_number, jr.department, jr.academic_year, jr.section]
        );
      }
      return { status: 200 as const, data: jr };
    });
    if (outcome.status !== 200) {
      res.status(outcome.status).json({ success: false, error: outcome.error });
      return;
    }
    res.json({ success: true, data: outcome.data });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/csv/preview', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  res.json({ success: true, data: { valid_count: rows.length, invalid_count: 0, preview: rows.slice(0, 50) } });
});

router.post('/professor/csv/confirm', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const filename = String(req.body?.filename || 'import.csv');
    const instId = await getProfessorInstitutionId(req.userId!);
    const job = (
      await postgresAdapter.query(
        `INSERT INTO csv_import_jobs (id, institution_id, uploaded_by, filename, total_rows, imported_rows, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $5, 'completed', NOW()) RETURNING *`,
        [makeId('csv'), instId, req.userId!, filename, rows.length]
      )
    ).rows[0];
    res.json({ success: true, data: job });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/csv/jobs', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authInst = await resolveAuthorizedInstitution(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!authInst.ok) {
      res.status(authInst.status).json({ success: false, error: authInst.error });
      return;
    }
    const rows = authInst.isSuperAdmin
      ? (await postgresAdapter.query(`SELECT * FROM csv_import_jobs ORDER BY created_at DESC LIMIT 50`)).rows
      : (await postgresAdapter.query(`SELECT * FROM csv_import_jobs WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 50`, [authInst.institutionId])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/practice/catalog/sync', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: { synced: true, platform: req.body?.platform || 'all' } });
});

// ============================================================================
// STUDENT ENROLLMENT, CAMPUS & ASSIGNMENTS ROUTES
// ============================================================================

router.get('/enrollment/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { enrolled: false, membership: null, pending_requests: [] } });
      return;
    }
    const mem = (
      await postgresAdapter.query(
        `SELECT m.*, i.name AS institution_name, i.code AS institution_code
         FROM institution_members m JOIN institutions i ON i.id = m.institution_id
         WHERE m.user_id = $1 AND m.status = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    const reqs = (await postgresAdapter.query(`SELECT * FROM join_requests WHERE user_id = $1 AND status = 'pending'`, [req.userId!])).rows;
    res.json({ success: true, data: { enrolled: Boolean(mem), membership: mem || null, pending_requests: reqs } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

const enrollmentCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.VITEST === 'true' || process.env.NODE_ENV === 'test' ? 100 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many enrollment code attempts. Please try again later.', code: 'RATE_LIMITED' }
});

router.post('/enrollment/validate-code', requireAuth, enrollmentCodeLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const code = String(req.body?.join_code || req.body?.code || '').trim();
    if (!code || code.length < 3 || code.length > 64) {
      res.status(400).json({ success: false, error: 'Please enter a valid institution code.' });
      return;
    }
    const inst = (
      await postgresAdapter.query(
        `SELECT id, name, code, enrollment_enabled, join_code_revoked, join_code_expires_at, join_code_max_uses, join_code_used_count
         FROM institutions WHERE join_code = $1`,
        [code]
      )
    ).rows[0] as any;
    if (!inst) {
      res.status(404).json({ success: false, error: 'Invalid institution code.' });
      return;
    }
    if (inst.enrollment_enabled === 0 || inst.join_code_revoked) {
      res.status(403).json({ success: false, error: 'This institution code is no longer active.' });
      return;
    }
    if (inst.join_code_expires_at && new Date(inst.join_code_expires_at).getTime() < Date.now()) {
      res.status(410).json({ success: false, error: 'This institution code has expired.' });
      return;
    }
    if (inst.join_code_max_uses !== null && inst.join_code_max_uses !== undefined && Number(inst.join_code_used_count || 0) >= Number(inst.join_code_max_uses)) {
      res.status(409).json({ success: false, error: 'This institution code has reached its usage limit.' });
      return;
    }
    res.json({
      success: true,
      data: {
        valid: true,
        institution: { id: inst.id, name: inst.name, code: inst.code }
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/enrollment/join
 * D-04 Approved: Direct institution enrollment with eligibility validation.
 * Atomic via pg_advisory_xact_lock; always assigns role='student'.
 */
router.post('/enrollment/join', requireAuth, enrollmentCodeLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const code = String(req.body?.join_code || req.body?.code || '').trim();
    const registerNumber = req.body?.register_number ? String(req.body.register_number).trim().slice(0, 64) : null;
    const department = req.body?.department ? String(req.body.department).trim().slice(0, 64) : null;
    const academicYear = req.body?.academic_year ? String(req.body.academic_year).trim().slice(0, 32) : null;
    const section = req.body?.section ? String(req.body.section).trim().slice(0, 16) : null;
    const userId = req.userId!;

    if (!code || code.length < 3 || code.length > 64) {
      res.status(400).json({ success: false, error: 'Valid institution code is required.' });
      return;
    }

    const outcome = await postgresAdapter.withTransaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [code]);
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`enroll:${userId}`]);

      const inst = (
        await client.query(
          `SELECT id, name, code, enrollment_enabled, join_code_revoked, join_code_expires_at, join_code_max_uses, join_code_used_count
           FROM institutions WHERE join_code = $1 FOR UPDATE`,
          [code]
        )
      ).rows[0] as any;

      if (!inst) {
        return { ok: false as const, status: 404, code: 'INVALID_CODE', error: 'Invalid institution code.' };
      }
      if (inst.enrollment_enabled === 0 || inst.join_code_revoked) {
        return { ok: false as const, status: 403, code: 'CODE_REVOKED', error: 'This institution code is inactive or revoked.' };
      }
      if (inst.join_code_expires_at && new Date(inst.join_code_expires_at).getTime() < Date.now()) {
        return { ok: false as const, status: 410, code: 'CODE_EXPIRED', error: 'This institution code has expired.' };
      }
      if (inst.join_code_max_uses !== null && inst.join_code_max_uses !== undefined && Number(inst.join_code_used_count || 0) >= Number(inst.join_code_max_uses)) {
        return { ok: false as const, status: 409, code: 'CODE_USAGE_EXHAUSTED', error: 'This institution code has reached its maximum usage limit.' };
      }

      const existing = (
        await client.query(
          `SELECT id, institution_id, status FROM institution_members WHERE user_id = $1 AND status = 'active' LIMIT 1`,
          [userId]
        )
      ).rows[0] as any;

      if (existing) {
        if (existing.institution_id === inst.id) {
          return { ok: false as const, status: 409, code: 'ALREADY_ENROLLED', error: 'You are already actively enrolled in this institution.' };
        }
        return { ok: false as const, status: 409, code: 'ACTIVE_MEMBERSHIP_EXISTS', error: 'You already have an active institution membership. Leave it before joining another.' };
      }

      const mem = (
        await client.query(
          `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
           ON CONFLICT (institution_id, user_id) DO UPDATE SET
             status = 'active',
             role = 'student',
             register_number = COALESCE(EXCLUDED.register_number, institution_members.register_number),
             department = COALESCE(EXCLUDED.department, institution_members.department),
             academic_year = COALESCE(EXCLUDED.academic_year, institution_members.academic_year),
             section = COALESCE(EXCLUDED.section, institution_members.section),
             updated_at = NOW()
           RETURNING *`,
          [makeId('mem'), inst.id, userId, registerNumber, department, academicYear, section]
        )
      ).rows[0];

      await client.query(
        `UPDATE institutions SET join_code_used_count = COALESCE(join_code_used_count, 0) + 1 WHERE id = $1`,
        [inst.id]
      );

      await client.query(
        `INSERT INTO audit_logs (id, institution_id, actor_user_id, action, target_type, target_id, details, created_at)
         VALUES ($1, $2, $3, 'student.direct_enrolled', 'institution_member', $4, $5, NOW())`,
        [makeId('aud'), inst.id, userId, mem.id, JSON.stringify({ department, academic_year: academicYear })]
      );

      await client.query(
        `INSERT INTO notifications (id, user_id, category, title, message, link, is_read, created_at)
         VALUES ($1, $2, 'institution', $3, $4, '/student/institution', false, NOW())`,
        [makeId('ntf'), userId, `Joined ${inst.name}`, `Your enrollment in ${inst.name} is now active.`]
      );

      await layeredCache.bumpScopeVersion(`student:${userId}`, client);
      await layeredCache.bumpScopeVersion(`campus:${inst.id}`, client);

      return {
        ok: true as const,
        membership: mem,
        institution: { id: inst.id, name: inst.name, code: inst.code }
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ success: false, code: outcome.code, error: outcome.error });
      return;
    }

    res.status(201).json({
      success: true,
      data: {
        enrolled: true,
        membership: outcome.membership,
        institution: outcome.institution
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/enrollment/request', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { join_method, join_code, institution_id, register_number, department, academic_year, section } = req.body || {};
    let instId = institution_id;
    if (!instId && join_code) {
      const inst = (await postgresAdapter.query(`SELECT id FROM institutions WHERE join_code = $1 AND enrollment_enabled = 1 AND COALESCE(join_code_revoked, false) = false`, [String(join_code).trim()])).rows[0];
      instId = inst?.id;
    }
    if (!instId) {
      res.status(400).json({ success: false, error: 'Valid institution or join_code required' });
      return;
    }
    const instRow = (
      await postgresAdapter.query<{ id: string; name: string; code: string }>(
        `SELECT id, name, code FROM institutions WHERE id = $1`,
        [instId]
      )
    ).rows[0] || { id: instId, name: 'Institution', code: '' };
    const existingPending = (
      await postgresAdapter.query(
        `SELECT * FROM join_requests WHERE institution_id = $1 AND user_id = $2 AND status = 'pending' LIMIT 1`,
        [instId, req.userId!]
      )
    ).rows[0];
    if (existingPending) {
      res.status(200).json({ success: true, data: { ...existingPending, enrolled: false, institution: instRow, alreadyPending: true } });
      return;
    }
    const jr = (
      await postgresAdapter.query(
        `INSERT INTO join_requests (id, institution_id, user_id, join_method, register_number, department, academic_year, section, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', NOW(), NOW()) RETURNING *`,
        [makeId('jr'), instId, req.userId!, join_method || 'join_code', register_number || null, department || null, academic_year || null, section || null]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: { ...jr, enrolled: false, institution: instRow } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/enrollment/requests/:requestId/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await postgresAdapter.query(`UPDATE join_requests SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND user_id = $2`, [String(req.params.requestId), req.userId!]);
    res.json({ success: true, data: { cancelled: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/enrollment/leave', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const active = (
      await postgresAdapter.query<{ id: string; institution_id: string }>(
        `SELECT id, institution_id FROM institution_members WHERE user_id = $1 AND role = 'student' AND status = 'active' LIMIT 1`,
        [userId]
      )
    ).rows[0];
    if (active) {
      await postgresAdapter.withTransaction(async (client) => {
        await client.query(
          `UPDATE institution_members SET status = 'removed', updated_at = NOW() WHERE id = $1`,
          [active.id]
        );
        await client.query(
          `INSERT INTO audit_logs (id, institution_id, actor_user_id, action, target_type, target_id, details, created_at)
           VALUES ($1, $2, $3, 'student.left_institution', 'institution_member', $4, '{}', NOW())`,
          [makeId('aud'), active.institution_id, userId, active.id]
        );
        await layeredCache.bumpScopeVersion(`student:${userId}`, client);
        await layeredCache.bumpScopeVersion(`campus:${active.institution_id}`, client);
      });
    }
    res.json({ success: true, data: { left: Boolean(active) } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/enrollment/accept-invite', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const token = String(req.body?.token || '').trim();
    const inv = (await postgresAdapter.query(`SELECT * FROM student_invites WHERE token = $1 AND status = 'pending'`, [token])).rows[0];
    if (!inv) {
      res.status(404).json({ success: false, error: 'Invite not found or already used' });
      return;
    }
    await postgresAdapter.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO institution_members (id, institution_id, user_id, role, register_number, department, academic_year, section, status, created_at, updated_at)
         VALUES ($1, $2, $3, 'student', $4, $5, $6, $7, 'active', NOW(), NOW())
         ON CONFLICT (institution_id, user_id) DO UPDATE SET status = 'active', role = 'student', updated_at = NOW()`,
        [makeId('mem'), inv.institution_id, req.userId!, inv.register_number, inv.department, inv.academic_year, inv.section]
      );
      await client.query(`UPDATE student_invites SET status = 'accepted' WHERE id = $1`, [inv.id]);
      await layeredCache.bumpScopeVersion(`student:${req.userId!}`, client);
      await layeredCache.bumpScopeVersion(`campus:${inv.institution_id}`, client);
    });
    res.json({ success: true, data: { accepted: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/campus/overview', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { institution: null, assignments: [], peers: 0 } });
      return;
    }
    const mem = (
      await postgresAdapter.query(
        `SELECT i.id, i.name, i.code, i.status AS institution_status, m.department, m.academic_year, m.section, m.register_number, m.status AS membership_status
         FROM institution_members m JOIN institutions i ON i.id = m.institution_id
         WHERE m.user_id = $1 AND m.status = 'active' AND COALESCE(i.status, 'active') = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) {
      res.json({ success: true, data: { institution: null, assignments: [], peers: 0 } });
      return;
    }
    const peers = (await postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM institution_members WHERE institution_id = $1 AND role = 'student' AND status = 'active'`, [mem.id])).rows[0]?.c || 0;
    const assignments = (await postgresAdapter.query(`SELECT * FROM assignments WHERE institution_id = $1 AND status = 'published' ORDER BY created_at DESC LIMIT 10`, [mem.id])).rows;
    res.json({ success: true, data: { institution: mem, assignments, peers } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/campus/leaderboard', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { rankings: [], total: 0 } });
      return;
    }
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT m.institution_id FROM institution_members m
         JOIN institutions i ON i.id = m.institution_id
         WHERE m.user_id = $1 AND m.status = 'active' AND COALESCE(i.status, 'active') = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) {
      res.status(403).json({ success: false, code: 'INSTITUTION_MEMBERSHIP_REQUIRED', error: 'Join an active institution to view the campus leaderboard.' });
      return;
    }
    const department = req.query.department ? String(req.query.department).trim() : null;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    const params: any[] = [mem.institution_id];
    let deptClause = '';
    if (department) {
      params.push(department);
      deptClause = ` AND LOWER(m.department) = LOWER($${params.length})`;
    }
    params.push(req.userId!, limit, offset);
    const ownerIdx = params.length - 2;
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const rows = (
      await postgresAdapter.query(
        `SELECT u.id, u.name, u.username, m.department, m.academic_year,
                COALESCE(ls.total_score, 0) AS total_score,
                COALESCE(ls.verified_problems_count, 0) AS verified_problems_count,
                COUNT(*) OVER()::int AS total_count
         FROM institution_members m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN leaderboard_scores ls ON ls.user_id = u.id
         LEFT JOIN leaderboard_preferences lp ON lp.user_id = u.id
         WHERE m.institution_id = $1
           AND m.status = 'active'
           AND m.role = 'student'
           ${deptClause}
           AND (COALESCE(lp.visibility, 'public') = 'public' OR u.id = $${ownerIdx})
         ORDER BY total_score DESC, u.id ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      )
    ).rows as any[];
    const total = rows.length > 0 ? Number(rows[0].total_count || rows.length) : 0;
    const rankings = rows.map(({ total_count, ...r }, idx) => ({ ...r, rank: offset + idx + 1 }));
    res.json({ success: true, data: { institution_id: mem.institution_id, rankings, total, limit, offset } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/assignments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: [] });
      return;
    }
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT m.institution_id FROM institution_members m
         JOIN institutions i ON i.id = m.institution_id
         WHERE m.user_id = $1 AND m.status = 'active' AND COALESCE(i.status, 'active') = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) {
      res.json({ success: true, data: [] });
      return;
    }
    const rows = (
      await postgresAdapter.query(
        `SELECT * FROM assignments WHERE institution_id = $1 AND status = 'published' ORDER BY created_at DESC`,
        [mem.institution_id]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/assignments/:id/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: { assignment_id: req.params.id, verified: false, status: 'PENDING_VERIFICATION', message: 'Evidence-based automatic assignment evaluation arrives in Phase 6.' } });
});

router.get('/student/courses', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { enrolled: false, courses: [], phase6Pending: true } });
      return;
    }
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT m.institution_id FROM institution_members m
         JOIN institutions i ON i.id = m.institution_id
         WHERE m.user_id = $1 AND m.status = 'active' AND COALESCE(i.status, 'active') = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) {
      res.json({ success: true, data: { enrolled: false, courses: [], phase6Pending: true } });
      return;
    }
    res.json({
      success: true,
      data: {
        enrolled: true,
        institution_id: mem.institution_id,
        courses: [],
        phase6Pending: true,
        message: 'Course authoring and module enrollments are scheduled for Phase 6.'
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/student/onboarding', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { current_step: 'profile', completed_steps: [], skipped_institution: false, is_completed: false } });
      return;
    }
    const row = (await postgresAdapter.query(`SELECT * FROM user_onboarding WHERE user_id = $1`, [userId])).rows[0] as any;
    if (!row) {
      res.json({ success: true, data: { current_step: 'profile', completed_steps: [], skipped_institution: false, is_completed: false } });
      return;
    }
    let completedSteps: string[] = [];
    try { completedSteps = JSON.parse(row.completed_steps || '[]'); } catch { completedSteps = []; }
    res.json({
      success: true,
      data: {
        current_step: row.current_step,
        completed_steps: completedSteps,
        skipped_institution: Boolean(row.skipped_institution),
        is_completed: Boolean(row.is_completed),
        completed_at: row.completed_at || null
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/student/onboarding', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const currentStep = String(req.body?.current_step || 'profile').slice(0, 32);
    const completedSteps = Array.isArray(req.body?.completed_steps)
      ? Array.from(new Set(req.body.completed_steps.map((s: any) => String(s).slice(0, 32))))
      : [];
    const skippedInstitution = Boolean(req.body?.skipped_institution);
    const isCompleted = Boolean(req.body?.is_completed);

    if (isPostgresEnabled()) {
      await postgresAdapter.query(
        `INSERT INTO user_onboarding (user_id, current_step, completed_steps, skipped_institution, is_completed, completed_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 THEN NOW() ELSE NULL END, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           current_step = EXCLUDED.current_step,
           completed_steps = EXCLUDED.completed_steps,
           skipped_institution = EXCLUDED.skipped_institution,
           is_completed = EXCLUDED.is_completed,
           completed_at = CASE WHEN EXCLUDED.is_completed THEN COALESCE(user_onboarding.completed_at, NOW()) ELSE NULL END,
           updated_at = NOW()`,
        [userId, currentStep, JSON.stringify(completedSteps), skippedInstitution, isCompleted]
      );
    }

    res.json({
      success: true,
      data: {
        current_step: currentStep,
        completed_steps: completedSteps,
        skipped_institution: skippedInstitution,
        is_completed: isCompleted
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    if (!isPostgresEnabled()) {
      res.json({ success: true, data: { items: [], unreadCount: 0 } });
      return;
    }
    const [itemsRes, unreadRes] = await Promise.all([
      postgresAdapter.query(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [userId]),
      postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = $1 AND is_read = false`, [userId])
    ]);
    res.json({
      success: true,
      data: {
        items: itemsRes.rows,
        unreadCount: Number(unreadRes.rows[0]?.c || 0)
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const resUpd = await postgresAdapter.query(
      `UPDATE notifications SET is_read = true, read_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING id`,
      [String(req.params.id), userId]
    );
    if ((resUpd.rowCount ?? 0) === 0) {
      res.status(404).json({ success: false, error: 'Notification not found' });
      return;
    }
    res.json({ success: true, data: { read: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await postgresAdapter.query(
      `UPDATE notifications SET is_read = true, read_at = NOW() WHERE user_id = $1 AND is_read = false`,
      [req.userId!]
    );
    res.json({ success: true, data: { readAll: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

export default router;
