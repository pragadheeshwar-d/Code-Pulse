import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import { AuthenticatedRequest, getUserRole, requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { layeredCache } from '../cache/layered-cache.js';
import {
  PLATFORM_EVIDENCE_CAPABILITY_MATRIX,
  escapeCsvCell,
  evaluateAssignmentFromEvidence,
  makeEntityId,
  normalizeCanonicalProblemId,
  recordManualEvaluation,
  validateSafeResourceUrl
} from '../services/evaluation.service.js';

const router = Router();

async function resolveInstScope(
  userId: string,
  explicitId?: string | null
): Promise<
  | { ok: true; institutionId: string; memberRole: string; isAdminTier: boolean; isSuperAdmin: boolean }
  | { ok: false; status: number; error: string }
> {
  if (!isPostgresEnabled()) {
    return { ok: false, status: 503, error: 'PostgreSQL is required for institutional management.' };
  }
  const role = await getUserRole(userId);
  const isSuperAdmin = role === 'super_admin';
  if (isSuperAdmin) {
    if (explicitId) {
      return { ok: true, institutionId: explicitId, memberRole: 'super_admin', isAdminTier: true, isSuperAdmin: true };
    }
    const first = (await postgresAdapter.query<{ id: string }>(`SELECT id FROM institutions ORDER BY created_at ASC LIMIT 1`)).rows[0];
    if (!first) return { ok: false, status: 404, error: 'No institutions configured.' };
    return { ok: true, institutionId: first.id, memberRole: 'super_admin', isAdminTier: true, isSuperAdmin: true };
  }

  const mems = (
    await postgresAdapter.query<{ institution_id: string; role: string; inst_status: string }>(
      `SELECT im.institution_id, im.role, COALESCE(i.status, 'active') AS inst_status
       FROM institution_members im
       JOIN institutions i ON i.id = im.institution_id
       WHERE im.user_id = $1 AND im.role IN ('professor', 'admin', 'institution_admin') AND im.status = 'active'
       ORDER BY im.created_at ASC`,
      [userId]
    )
  ).rows;
  if (mems.length === 0) {
    return { ok: false, status: 403, error: 'Active professor or institution admin membership required.' };
  }
  const chosen = explicitId ? mems.find((m) => m.institution_id === explicitId) : mems[0];
  if (!chosen) {
    return { ok: false, status: 403, error: 'Cross-institution access denied.' };
  }
  if (chosen.inst_status === 'suspended') {
    return { ok: false, status: 403, error: 'This institution is currently suspended.' };
  }
  return {
    ok: true,
    institutionId: chosen.institution_id,
    memberRole: chosen.role,
    isAdminTier: chosen.role === 'admin' || chosen.role === 'institution_admin',
    isSuperAdmin: false
  };
}

// ============================================================================
// CONSOLIDATED PROFESSOR DASHBOARD SUMMARY
// ============================================================================
router.get('/professor/dashboard/summary', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!scope.ok) {
      res.status(scope.status).json({ success: false, error: scope.error });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');

    const { data, cacheHit } = await layeredCache.readThrough({
      resource: 'professor_summary',
      scope: 'institution',
      scopeId: scope.institutionId,
      params: `v6_summary:${req.userId!}:${scope.memberRole}`,
      loader: async () => {
        const resRow = (
          await postgresAdapter.query(
            `SELECT
               (SELECT row_to_json(i) FROM institutions i WHERE i.id = $1) AS institution,
               (SELECT COUNT(*)::int FROM institution_members WHERE institution_id = $1 AND role = 'student' AND status = 'active') AS total_students,
               (SELECT COUNT(*)::int FROM institution_members WHERE institution_id = $1 AND role IN ('professor', 'admin') AND status = 'active') AS total_professors,
               (SELECT COUNT(*)::int FROM departments WHERE institution_id = $1 AND status = 'active') AS total_departments,
               (SELECT COUNT(*)::int FROM batches WHERE institution_id = $1 AND is_active = 1) AS total_batches,
               (SELECT COUNT(*)::int FROM sections WHERE institution_id = $1 AND status = 'active') AS total_sections,
               (SELECT COUNT(*)::int FROM courses WHERE institution_id = $1 AND status = 'published') AS active_courses,
               (SELECT COUNT(*)::int FROM assignments WHERE institution_id = $1 AND status = 'published') AS active_assignments,
               (SELECT COUNT(*)::int FROM assignment_evaluations WHERE institution_id = $1 AND status = 'MANUAL_REVIEW_REQUIRED') AS pending_evaluations,
               (SELECT COALESCE(SUM(COALESCE(ls.verified_problems_count, 0)), 0)::int
                FROM institution_members im
                LEFT JOIN leaderboard_scores ls ON ls.user_id = im.user_id
                WHERE im.institution_id = $1 AND im.role = 'student' AND im.status = 'active') AS total_problems_solved,
               (SELECT COUNT(DISTINCT im.user_id)::int
                FROM institution_members im
                JOIN platform_accounts pa ON pa.user_id = im.user_id AND pa.connection_status = 'connected' AND pa.is_verified = 1
                WHERE im.institution_id = $1 AND im.role = 'student' AND im.status = 'active') AS verified_platform_students,
               (SELECT COUNT(DISTINCT im.user_id)::int
                FROM institution_members im
                LEFT JOIN platform_accounts pa ON pa.user_id = im.user_id AND pa.connection_status = 'connected' AND pa.is_verified = 1
                WHERE im.institution_id = $1 AND im.role = 'student' AND im.status = 'active'
                  AND (pa.last_synced_at IS NULL OR pa.last_synced_at < NOW() - INTERVAL '7 days')) AS stale_sync_students`,
            [scope.institutionId]
          )
        ).rows[0] as any;
        const anns = (
          await postgresAdapter.query(
            `SELECT id, title, audience_type, status, published_at, created_at
             FROM announcements WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 5`,
            [scope.institutionId]
          )
        ).rows;
        return {
          institution: resRow.institution,
          metrics: {
            total_students: Number(resRow.total_students || 0),
            total_professors: Number(resRow.total_professors || 0),
            verified_platform_students: Number(resRow.verified_platform_students || 0),
            unlinked_students: Math.max(0, Number(resRow.total_students || 0) - Number(resRow.verified_platform_students || 0)),
            stale_sync_students: Number(resRow.stale_sync_students || 0),
            total_departments: Number(resRow.total_departments || 0),
            total_batches: Number(resRow.total_batches || 0),
            total_sections: Number(resRow.total_sections || 0),
            active_courses: Number(resRow.active_courses || 0),
            active_assignments: Number(resRow.active_assignments || 0),
            pending_evaluations: Number(resRow.pending_evaluations || 0),
            total_problems_solved: Number(resRow.total_problems_solved || 0)
          },
          recent_announcements: anns,
          capability_matrix: PLATFORM_EVIDENCE_CAPABILITY_MATRIX,
          permissions: { memberRole: scope.memberRole, isAdminTier: scope.isAdminTier, isSuperAdmin: scope.isSuperAdmin }
        };
      }
    });
    res.setHeader('X-Cache', cacheHit === 'miss' ? 'MISS' : `HIT-${cacheHit.toUpperCase()}`);
    res.json({ success: true, data });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// DEPARTMENTS & SECTIONS
// ============================================================================
router.get('/professor/departments', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(
        `SELECT d.*,
          (SELECT COUNT(*)::int FROM institution_members m WHERE m.institution_id = d.institution_id AND m.role = 'student' AND m.status = 'active' AND LOWER(m.department) = LOWER(d.code)) AS student_count
         FROM departments d WHERE d.institution_id = $1 ORDER BY d.name ASC`,
        [scope.institutionId]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/departments', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!, req.body?.institution_id ? String(req.body.institution_id) : undefined);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required to manage departments.' }); return; }
    const code = String(req.body?.code || '').trim().toUpperCase().slice(0, 24);
    const name = String(req.body?.name || '').trim().slice(0, 120);
    if (!code || !name) { res.status(400).json({ success: false, error: 'Department code and name are required.' }); return; }
    const id = makeEntityId('dept');
    try {
      const row = (
        await postgresAdapter.query(
          `INSERT INTO departments (id, institution_id, code, name, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'active', NOW(), NOW()) RETURNING *`,
          [id, scope.institutionId, code, name]
        )
      ).rows[0];
      await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`);
      res.status(201).json({ success: true, data: row });
    } catch (e: any) {
      if (e?.code === '23505') {
        res.status(409).json({ success: false, error: 'A department with this code already exists in this institution.' });
        return;
      }
      throw e;
    }
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/professor/departments/:id', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    const status = req.body?.status === 'archived' ? 'archived' : req.body?.status === 'active' ? 'active' : null;
    const name = req.body?.name ? String(req.body.name).trim().slice(0, 120) : null;
    const upd = await postgresAdapter.query(
      `UPDATE departments SET name = COALESCE($1, name), status = COALESCE($2, status), updated_at = NOW()
       WHERE id = $3 AND institution_id = $4 RETURNING *`,
      [name, status, String(req.params.id), scope.institutionId]
    );
    if ((upd.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Department not found.' }); return; }
    await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`);
    res.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/sections', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(`SELECT * FROM sections WHERE institution_id = $1 ORDER BY name ASC`, [scope.institutionId])
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/sections', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    const name = String(req.body?.name || '').trim().slice(0, 64);
    if (!name) { res.status(400).json({ success: false, error: 'Section name is required.' }); return; }
    const deptId = req.body?.department_id ? String(req.body.department_id) : null;
    if (deptId) {
      const checkDept = await postgresAdapter.query(`SELECT id FROM departments WHERE id = $1 AND institution_id = $2`, [deptId, scope.institutionId]);
      if ((checkDept.rowCount ?? 0) === 0) {
        res.status(400).json({ success: false, error: 'Department does not belong to this institution.' });
        return;
      }
    }
    const row = (
      await postgresAdapter.query(
        `INSERT INTO sections (id, institution_id, department_id, batch_id, name, academic_year, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'active', NOW(), NOW()) RETURNING *`,
        [makeEntityId('sec'), scope.institutionId, deptId, req.body?.batch_id || null, name, req.body?.academic_year || null]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    if (err?.code === '23505') { res.status(409).json({ success: false, error: 'Section already exists.' }); return; }
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// ENROLLMENT CODE MANAGEMENT, MEMBERSHIP & SCOPES (Institution Admin tier)
// ============================================================================
router.post('/professor/enrollment/codes', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    const code = `CP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const maxUses = req.body?.max_uses ? Math.max(1, Number(req.body.max_uses)) : null;
    const expiresDays = req.body?.expires_in_days ? Math.max(1, Math.min(365, Number(req.body.expires_in_days))) : 30;
    const expiresAt = new Date(Date.now() + expiresDays * 86400000).toISOString();
    const row = (
      await postgresAdapter.query(
        `UPDATE institutions
         SET join_code = $1, join_code_expires_at = $2, join_code_revoked = false,
             join_code_max_uses = $3, join_code_used_count = 0, updated_at = NOW()
         WHERE id = $4 RETURNING id, name, code, join_code, join_code_expires_at, join_code_max_uses, join_code_used_count, join_code_revoked`,
        [code, expiresAt, maxUses, scope.institutionId]
      )
    ).rows[0];
    await postgresAdapter.query(
      `INSERT INTO audit_logs (id, institution_id, actor_user_id, action, target_type, target_id, details, created_at)
       VALUES ($1, $2, $3, 'institution.join_code_rotated', 'institution', $2, $4, NOW())`,
      [makeEntityId('aud'), scope.institutionId, req.userId!, JSON.stringify({ maxUses, expiresAt })]
    );
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/enrollment/codes/revoke', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    await postgresAdapter.query(`UPDATE institutions SET join_code_revoked = true, updated_at = NOW() WHERE id = $1`, [scope.institutionId]);
    res.json({ success: true, data: { revoked: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/professor/students/:studentId/membership', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    const studentId = String(req.params.studentId);
    const nextStatus = ['active', 'suspended', 'removed'].includes(req.body?.status) ? req.body.status : null;
    const upd = await postgresAdapter.query(
      `UPDATE institution_members
       SET status = COALESCE($1, status),
           department = COALESCE($2, department),
           section = COALESCE($3, section),
           academic_year = COALESCE($4, academic_year),
           updated_at = NOW()
       WHERE institution_id = $5 AND user_id = $6 AND role = 'student'
       RETURNING *`,
      [nextStatus, req.body?.department || null, req.body?.section || null, req.body?.academic_year || null, scope.institutionId, studentId]
    );
    if ((upd.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Student membership not found.' }); return; }
    await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`);
    await layeredCache.bumpScopeVersion(`student:${studentId}`);
    await layeredCache.bumpScopeVersion(`campus:${scope.institutionId}`);
    res.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/scopes', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (await postgresAdapter.query(`SELECT * FROM professor_scopes WHERE institution_id = $1 ORDER BY created_at DESC`, [scope.institutionId])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/scopes', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    const { professor_user_id, scope_type, scope_id } = req.body || {};
    if (!professor_user_id || !scope_type || !scope_id) {
      res.status(400).json({ success: false, error: 'professor_user_id, scope_type, and scope_id are required.' });
      return;
    }
    const targetProf = await postgresAdapter.query(
      `SELECT id FROM institution_members WHERE institution_id = $1 AND user_id = $2 AND role IN ('professor', 'admin') AND status = 'active'`,
      [scope.institutionId, professor_user_id]
    );
    if ((targetProf.rowCount ?? 0) === 0) {
      res.status(400).json({ success: false, error: 'Target user is not an active professor in this institution.' });
      return;
    }
    const row = (
      await postgresAdapter.query(
        `INSERT INTO professor_scopes (id, institution_id, professor_user_id, scope_type, scope_id, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (institution_id, professor_user_id, scope_type, scope_id) DO NOTHING
         RETURNING *`,
        [makeEntityId('psc'), scope.institutionId, professor_user_id, scope_type, scope_id, req.userId!]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row || { exists: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.delete('/professor/scopes/:id', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    if (!scope.isAdminTier) { res.status(403).json({ success: false, error: 'Institution admin permission required.' }); return; }
    await postgresAdapter.query(`DELETE FROM professor_scopes WHERE id = $1 AND institution_id = $2`, [String(req.params.id), scope.institutionId]);
    res.json({ success: true, data: { deleted: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// COURSES, MODULES, RESOURCES & STUDENT COURSE VIEWS
// ============================================================================
router.get('/professor/courses', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!, req.query.institution_id ? String(req.query.institution_id) : undefined);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(
        `SELECT c.*,
           (SELECT COUNT(*)::int FROM course_modules m WHERE m.course_id = c.id) AS module_count,
           (SELECT COUNT(*)::int FROM course_enrollments e WHERE e.course_id = c.id AND e.status = 'active') AS student_count
         FROM courses c WHERE c.institution_id = $1 ORDER BY c.created_at DESC`,
        [scope.institutionId]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const title = String(req.body?.title || '').trim().slice(0, 160);
    if (!title) { res.status(400).json({ success: false, error: 'Course title is required.' }); return; }
    const id = makeEntityId('crs');
    const row = await postgresAdapter.withTransaction(async (client) => {
      const c = (
        await client.query(
          `INSERT INTO courses (id, institution_id, owner_user_id, department_id, batch_id, title, description, audience_type, audience_id, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'draft', NOW(), NOW()) RETURNING *`,
          [
            id,
            scope.institutionId,
            req.userId!,
            req.body?.department_id || null,
            req.body?.batch_id || null,
            title,
            req.body?.description || null,
            req.body?.audience_type || 'institution',
            req.body?.audience_id || null
          ]
        )
      ).rows[0];
      await client.query(
        `INSERT INTO course_instructors (course_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING`,
        [id, req.userId!]
      );
      await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`, client);
      return c;
    });
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/courses/:courseId', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const course = (
      await postgresAdapter.query(`SELECT * FROM courses WHERE id = $1 AND institution_id = $2`, [String(req.params.courseId), scope.institutionId])
    ).rows[0];
    if (!course) { res.status(404).json({ success: false, error: 'Course not found.' }); return; }
    const modules = (await postgresAdapter.query(`SELECT * FROM course_modules WHERE course_id = $1 ORDER BY sort_order ASC, created_at ASC`, [course.id])).rows as any[];
    const resources = modules.length > 0
      ? (await postgresAdapter.query(`SELECT * FROM course_resources WHERE module_id = ANY($1::text[]) ORDER BY sort_order ASC`, [modules.map((m) => m.id)])).rows
      : [];
    const modsWithRes = modules.map((m) => ({
      ...m,
      resources: resources.filter((r: any) => r.module_id === m.id)
    }));
    res.json({ success: true, data: { ...course, modules: modsWithRes } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses/:courseId/publish', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const upd = await postgresAdapter.query(
      `UPDATE courses SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
       WHERE id = $1 AND institution_id = $2 RETURNING *`,
      [String(req.params.courseId), scope.institutionId]
    );
    if ((upd.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Course not found.' }); return; }
    await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`);
    res.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses/:courseId/archive', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const upd = await postgresAdapter.query(
      `UPDATE courses SET status = 'archived', updated_at = NOW() WHERE id = $1 AND institution_id = $2 RETURNING *`,
      [String(req.params.courseId), scope.institutionId]
    );
    if ((upd.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Course not found.' }); return; }
    await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`);
    res.json({ success: true, data: upd.rows[0] });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses/:courseId/modules', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const course = await postgresAdapter.query(`SELECT id FROM courses WHERE id = $1 AND institution_id = $2`, [String(req.params.courseId), scope.institutionId]);
    if ((course.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Course not found.' }); return; }
    const title = String(req.body?.title || '').trim().slice(0, 160);
    if (!title) { res.status(400).json({ success: false, error: 'Module title is required.' }); return; }
    const row = (
      await postgresAdapter.query(
        `INSERT INTO course_modules (id, course_id, title, description, module_type, sort_order, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'published', NOW(), NOW()) RETURNING *`,
        [makeEntityId('mod'), String(req.params.courseId), title, req.body?.description || null, req.body?.module_type || 'reading', Number(req.body?.sort_order || 0)]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses/:courseId/modules/:moduleId/resources', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const mod = await postgresAdapter.query(
      `SELECT m.id FROM course_modules m JOIN courses c ON c.id = m.course_id
       WHERE m.id = $1 AND c.id = $2 AND c.institution_id = $3`,
      [String(req.params.moduleId), String(req.params.courseId), scope.institutionId]
    );
    if ((mod.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Module not found.' }); return; }
    const urlCheck = validateSafeResourceUrl(String(req.body?.url || ''));
    if (!urlCheck.ok) { res.status(400).json({ success: false, error: urlCheck.error }); return; }
    const title = String(req.body?.title || '').trim().slice(0, 160);
    if (!title) { res.status(400).json({ success: false, error: 'Resource title is required.' }); return; }
    const row = (
      await postgresAdapter.query(
        `INSERT INTO course_resources (id, module_id, title, resource_type, url, sort_order, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW()) RETURNING *`,
        [makeEntityId('res'), String(req.params.moduleId), title, req.body?.resource_type || 'link', urlCheck.url, Number(req.body?.sort_order || 0)]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/courses/:courseId/enroll', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const courseId = String(req.params.courseId);
    const course = await postgresAdapter.query(`SELECT id FROM courses WHERE id = $1 AND institution_id = $2`, [courseId, scope.institutionId]);
    if ((course.rowCount ?? 0) === 0) { res.status(404).json({ success: false, error: 'Course not found.' }); return; }
    const studentIds: string[] = Array.isArray(req.body?.student_ids) ? req.body.student_ids.map(String) : [];
    const enrolled = await postgresAdapter.withTransaction(async (client) => {
      let count = 0;
      if (studentIds.length > 0) {
        const validStudents = await client.query<{ user_id: string }>(
          `SELECT user_id FROM institution_members WHERE institution_id = $1 AND user_id = ANY($2::text[]) AND role = 'student' AND status = 'active'`,
          [scope.institutionId, studentIds]
        );
        for (const s of validStudents.rows) {
          await client.query(
            `INSERT INTO course_enrollments (id, course_id, student_id, status, enrolled_at)
             VALUES ($1, $2, $3, 'active', NOW())
             ON CONFLICT (course_id, student_id) DO UPDATE SET status = 'active'`,
            [makeEntityId('cen'), courseId, s.user_id]
          );
          count++;
        }
      } else {
        const resAll = await client.query(
          `INSERT INTO course_enrollments (id, course_id, student_id, status, enrolled_at)
           SELECT 'cen_' || substr(md5(random()::text || user_id), 1, 16), $1, user_id, 'active', NOW()
           FROM institution_members WHERE institution_id = $2 AND role = 'student' AND status = 'active'
           ON CONFLICT (course_id, student_id) DO UPDATE SET status = 'active'`,
          [courseId, scope.institutionId]
        );
        count = resAll.rowCount ?? 0;
      }
      return count;
    });
    res.json({ success: true, data: { enrolled } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// Override student courses with real published courses & modules
router.get('/student/courses/v6', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isPostgresEnabled()) { res.json({ success: true, data: { enrolled: false, courses: [] } }); return; }
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT institution_id FROM institution_members WHERE user_id = $1 AND status = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) { res.json({ success: true, data: { enrolled: false, courses: [] } }); return; }
    const courses = (
      await postgresAdapter.query(
        `SELECT c.*,
           (SELECT COUNT(*)::int FROM course_modules m WHERE m.course_id = c.id AND m.status = 'published') AS module_count
         FROM courses c
         WHERE c.institution_id = $1
           AND c.status = 'published'
           AND (
             c.audience_type = 'institution'
             OR EXISTS (SELECT 1 FROM course_enrollments ce WHERE ce.course_id = c.id AND ce.student_id = $2 AND ce.status = 'active')
           )
         ORDER BY c.published_at DESC NULLS LAST, c.created_at DESC`,
        [mem.institution_id, req.userId!]
      )
    ).rows;
    res.json({ success: true, data: { enrolled: true, institution_id: mem.institution_id, courses } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/student/courses/:courseId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT institution_id FROM institution_members WHERE user_id = $1 AND status = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) { res.status(403).json({ success: false, error: 'Active institution membership required.' }); return; }
    const course = (
      await postgresAdapter.query(
        `SELECT c.* FROM courses c
         WHERE c.id = $1 AND c.institution_id = $2 AND c.status = 'published'
           AND (c.audience_type = 'institution' OR EXISTS (SELECT 1 FROM course_enrollments ce WHERE ce.course_id = c.id AND ce.student_id = $3 AND ce.status = 'active'))`,
        [String(req.params.courseId), mem.institution_id, req.userId!]
      )
    ).rows[0];
    if (!course) { res.status(404).json({ success: false, error: 'Course not found or access denied.' }); return; }
    const modules = (await postgresAdapter.query(`SELECT * FROM course_modules WHERE course_id = $1 AND status = 'published' ORDER BY sort_order ASC`, [course.id])).rows as any[];
    const resources = modules.length > 0
      ? (await postgresAdapter.query(`SELECT * FROM course_resources WHERE module_id = ANY($1::text[]) ORDER BY sort_order ASC`, [modules.map((m) => m.id)])).rows
      : [];
    res.json({
      success: true,
      data: {
        ...course,
        modules: modules.map((m) => ({ ...m, resources: resources.filter((r: any) => r.module_id === m.id) }))
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// EVIDENCE-BASED & MANUAL ASSIGNMENT EVALUATION (D-07)
// ============================================================================
router.post('/professor/assignments/:id/evaluate', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const stats = await evaluateAssignmentFromEvidence(String(req.params.id), scope.institutionId);
    res.json({ success: true, data: stats });
  } catch (err: any) {
    if (err?.message === 'ASSIGNMENT_NOT_FOUND') { res.status(404).json({ success: false, error: 'Assignment not found.' }); return; }
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/evaluations', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const params: any[] = [scope.institutionId];
    let clause = '';
    if (statusFilter) {
      params.push(statusFilter);
      clause = ` AND e.status = $${params.length}`;
    }
    const rows = (
      await postgresAdapter.query(
        `SELECT e.*, u.name AS student_name, u.username AS student_username,
                a.title AS assignment_title, ap.platform, ap.title AS problem_title, ap.canonical_problem_id
         FROM assignment_evaluations e
         JOIN users u ON u.id = e.student_id
         JOIN assignments a ON a.id = e.assignment_id
         JOIN assignment_problems ap ON ap.id = e.assignment_problem_id
         WHERE e.institution_id = $1 ${clause}
         ORDER BY e.updated_at DESC
         LIMIT 200`,
        params
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/evaluations/manual', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const { assignment_id, assignment_problem_id, student_id, status, marks_awarded, feedback, reason } = req.body || {};
    if (!assignment_id || !assignment_problem_id || !student_id || !['MANUALLY_VERIFIED', 'REJECTED', 'MANUAL_REVIEW_REQUIRED'].includes(status)) {
      res.status(400).json({ success: false, error: 'Valid assignment_id, assignment_problem_id, student_id, and status are required.' });
      return;
    }
    const saved = await recordManualEvaluation({
      assignmentId: String(assignment_id),
      assignmentProblemId: String(assignment_problem_id),
      studentId: String(student_id),
      institutionId: scope.institutionId,
      evaluatorUserId: req.userId!,
      status,
      marksAwarded: Number(marks_awarded ?? 0),
      feedback: feedback ? String(feedback) : null,
      reason: reason ? String(reason) : null
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    if (String(err?.message).startsWith('INVALID_MARKS')) { res.status(400).json({ success: false, error: err.message }); return; }
    if (err?.message === 'ASSIGNMENT_PROBLEM_NOT_FOUND' || err?.message === 'STUDENT_NOT_IN_INSTITUTION') {
      res.status(404).json({ success: false, error: err.message });
      return;
    }
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/professor/evaluations/:id/audit', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(
        `SELECT * FROM assignment_evaluation_audit WHERE evaluation_id = $1 AND institution_id = $2 ORDER BY created_at DESC`,
        [String(req.params.id), scope.institutionId]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/student/assignments/detailed', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const mem = (
      await postgresAdapter.query<{ institution_id: string }>(
        `SELECT institution_id FROM institution_members WHERE user_id = $1 AND status = 'active' LIMIT 1`,
        [req.userId!]
      )
    ).rows[0];
    if (!mem) { res.json({ success: true, data: [] }); return; }
    const rows = (
      await postgresAdapter.query(
        `SELECT a.*, ap.id AS problem_row_id, ap.platform, ap.title AS problem_title, ap.url AS problem_url,
                ap.canonical_problem_id, ap.marks AS problem_marks,
                e.status AS evaluation_status, e.evaluation_method, e.marks_awarded, e.max_marks AS eval_max_marks,
                e.feedback, e.submitted_at, e.evaluated_at
         FROM assignments a
         LEFT JOIN assignment_problems ap ON ap.assignment_id = a.id
         LEFT JOIN assignment_evaluations e ON e.assignment_problem_id = ap.id AND e.student_id = $2
         WHERE a.institution_id = $1 AND a.status = 'published'
         ORDER BY a.due_date ASC NULLS LAST, a.created_at DESC`,
        [mem.institution_id, req.userId!]
      )
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// ANNOUNCEMENTS & DEDUPLICATED NOTIFICATIONS
// ============================================================================
router.get('/professor/announcements', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(`SELECT * FROM announcements WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 50`, [scope.institutionId])
    ).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/announcements', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const title = String(req.body?.title || '').trim().slice(0, 160);
    const body = String(req.body?.body || '').trim().slice(0, 2000);
    if (!title || !body) { res.status(400).json({ success: false, error: 'Title and body are required.' }); return; }
    const row = (
      await postgresAdapter.query(
        `INSERT INTO announcements (id, institution_id, author_user_id, title, body, audience_type, audience_id, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft', NOW(), NOW()) RETURNING *`,
        [makeEntityId('ann'), scope.institutionId, req.userId!, title, body, req.body?.audience_type || 'institution', req.body?.audience_id || null]
      )
    ).rows[0];
    res.status(201).json({ success: true, data: row });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/professor/announcements/:id/publish', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const annId = String(req.params.id);
    const result = await postgresAdapter.withTransaction(async (client) => {
      const annRes = await client.query(
        `UPDATE announcements SET status = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
         WHERE id = $1 AND institution_id = $2 RETURNING *`,
        [annId, scope.institutionId]
      );
      const ann = annRes.rows[0] as any;
      if (!ann) return null;

      // Deduplicated notifications via deterministic ID
      const recipients = await client.query<{ user_id: string }>(
        `SELECT user_id FROM institution_members WHERE institution_id = $1 AND role = 'student' AND status = 'active'`,
        [scope.institutionId]
      );
      let notified = 0;
      for (const r of recipients.rows) {
        const ins = await client.query(
          `INSERT INTO notifications (id, user_id, category, title, message, link, is_read, created_at)
           VALUES ($1, $2, 'announcement', $3, $4, '/student/institution', false, NOW())
           ON CONFLICT (id) DO NOTHING`,
          [`ntf_${annId}_${r.user_id}`, r.user_id, ann.title, ann.body]
        );
        notified += ins.rowCount ?? 0;
      }
      await layeredCache.bumpScopeVersion(`institution:${scope.institutionId}`, client);
      return { announcement: ann, notified };
    });
    if (!result) { res.status(404).json({ success: false, error: 'Announcement not found.' }); return; }
    res.json({ success: true, data: result });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// Safe formula-injection-protected detailed academic export
router.get('/professor/reports/evaluations/export', requireAuth, requireRole('professor', 'admin', 'super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = await resolveInstScope(req.userId!);
    if (!scope.ok) { res.status(scope.status).json({ success: false, error: scope.error }); return; }
    const rows = (
      await postgresAdapter.query(
        `SELECT u.name AS student_name, a.title AS assignment_title, ap.platform, ap.canonical_problem_id,
                e.status, e.evaluation_method, e.marks_awarded, e.max_marks, e.feedback
         FROM assignment_evaluations e
         JOIN users u ON u.id = e.student_id
         JOIN assignments a ON a.id = e.assignment_id
         JOIN assignment_problems ap ON ap.id = e.assignment_problem_id
         WHERE e.institution_id = $1
         ORDER BY a.title ASC, u.name ASC
         LIMIT 5000`,
        [scope.institutionId]
      )
    ).rows as any[];
    const header = 'student_name,assignment_title,platform,canonical_problem_id,status,evaluation_method,marks_awarded,max_marks,feedback';
    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.student_name),
        escapeCsvCell(r.assignment_title),
        escapeCsvCell(r.platform),
        escapeCsvCell(r.canonical_problem_id),
        escapeCsvCell(r.status),
        escapeCsvCell(r.evaluation_method),
        Number(r.marks_awarded || 0),
        Number(r.max_marks || 0),
        escapeCsvCell(r.feedback || '')
      ].join(',')
    );
    res.setHeader('Content-Disposition', 'attachment; filename="codepulse-evaluations-report.csv"');
    res.type('text/csv; charset=utf-8').send([header, ...lines].join('\n'));
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

export { normalizeCanonicalProblemId };
export default router;
