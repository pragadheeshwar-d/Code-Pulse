import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import { ProfessorService } from '../services/professor';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', requireAuth);

/**
 * GET /api/assignments
 * Returns all published institutional assignments targeted at the authenticated student.
 */
app.get('/', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;

  const activeMember = await db.prepare(
    `SELECT institution_id FROM institution_members WHERE user_id = ? AND status = 'active' LIMIT 1`
  ).bind(userId).first<{ institution_id: string }>();

  if (!activeMember) {
    return c.json({
      success: false,
      error: 'Assignments are only available to enrolled institutional students.',
      code: 'NOT_ENROLLED'
    }, 403);
  }

  const { results: pendingRows } = await db.prepare(
    `SELECT a.id, a.institution_id
     FROM assignment_progress ap
     JOIN assignments a ON a.id = ap.assignment_id
     WHERE ap.student_id = ? AND a.status = 'published' AND ap.status != 'completed'`
  ).bind(userId).all<{ id: string; institution_id: string }>();

  if (pendingRows && pendingRows.length > 0) {
    const profService = new ProfessorService(db);
    for (const row of pendingRows) {
      await profService.materializeAndSyncAssignmentProgress(row.institution_id, row.id).catch(() => {});
    }
  }

  const { results: rows } = await db.prepare(
    `SELECT a.id, a.institution_id, a.title, a.description, a.instructions, a.platform, a.difficulty,
            a.is_mandatory, a.start_date, a.due_date, a.published_at,
            i.name as institution_name,
            u.name as professor_name,
            COALESCE(ap.status, 'not_started') as progress_status,
            COALESCE(ap.solved_problems_count, 0) as solved_problems_count,
            COALESCE(ap.total_problems_count, (SELECT COUNT(*) FROM assignment_problems ap2 WHERE ap2.assignment_id = a.id)) as total_problems_count,
            ap.solved_problem_ids,
            ap.completed_at,
            ap.last_verified_at
     FROM assignment_progress ap
     JOIN assignments a ON a.id = ap.assignment_id
     LEFT JOIN institutions i ON i.id = a.institution_id
     LEFT JOIN users u ON u.id = a.created_by
     WHERE ap.student_id = ? AND a.status = 'published'
     ORDER BY a.due_date ASC, a.created_at DESC`
  ).bind(userId).all<any>();

  const assignmentIds = (rows || []).map(r => r.id);
  const problemsByAssignment = new Map<string, any[]>();
  if (assignmentIds.length > 0) {
    const ph = assignmentIds.map(() => '?').join(',');
    const { results: probs } = await db.prepare(
      `SELECT * FROM assignment_problems WHERE assignment_id IN (${ph}) ORDER BY order_index ASC`
    ).bind(...assignmentIds).all<any>();
    for (const p of probs || []) {
      if (!problemsByAssignment.has(p.assignment_id)) problemsByAssignment.set(p.assignment_id, []);
      problemsByAssignment.get(p.assignment_id)!.push(p);
    }
  }

  const data = (rows || []).map(r => {
    let solvedIds: string[] = [];
    try {
      solvedIds = r.solved_problem_ids ? JSON.parse(r.solved_problem_ids) : [];
    } catch {}
    const problems = (problemsByAssignment.get(r.id) || []).map(p => ({
      ...p,
      is_solved: solvedIds.includes(p.id)
    }));
    return {
      ...r,
      problems
    };
  });

  return c.json({ success: true, data });
});

/**
 * POST /api/assignments/:id/verify
 * Re-verifies the student's assignment completion strictly from verified synced solves.
 */
app.post('/:id/verify', async (c) => {
  const userId = c.get('userId');
  const assignmentId = c.req.param('id');
  const db = c.env.DB;

  const progressRow = await db.prepare(
    `SELECT a.institution_id
     FROM assignment_progress ap
     JOIN assignments a ON a.id = ap.assignment_id
     WHERE ap.assignment_id = ? AND ap.student_id = ? AND a.status = 'published'`
  ).bind(assignmentId, userId).first<{ institution_id: string }>();

  if (!progressRow) {
    return c.json({ success: false, error: 'Assignment not found for your account' }, 404);
  }

  const service = new ProfessorService(db);
  await service.materializeAndSyncAssignmentProgress(progressRow.institution_id, assignmentId);

  const updated = await db.prepare(
    `SELECT status as progress_status, solved_problems_count, total_problems_count, solved_problem_ids, completed_at, last_verified_at
     FROM assignment_progress WHERE assignment_id = ? AND student_id = ?`
  ).bind(assignmentId, userId).first<any>();

  return c.json({ success: true, data: updated });
});

export default app;
