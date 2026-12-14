import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth';
import { ProfessorService } from '../services/professor';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', requireAuth);

async function resolveActiveStudentInstitution(db: D1Database, userId: string) {
  return db
    .prepare(
      `SELECT im.*, i.name as institution_name, i.code as institution_code, i.city, i.country
       FROM institution_members im
       JOIN institutions i ON i.id = im.institution_id
       WHERE im.user_id = ? AND im.status = 'active' AND i.status = 'active'
       LIMIT 1`
    )
    .bind(userId)
    .first<any>();
}

/**
 * GET /api/campus/overview
 * Strictly protected: ordinary public users without an active institution get 403.
 */
app.get('/overview', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const membership = await resolveActiveStudentInstitution(db, userId);
  if (!membership) {
    return c.json({
      success: false,
      error: 'Campus workspace is only available for enrolled institutional members.',
      code: 'NOT_ENROLLED'
    }, 403);
  }

  const [{ results: batches }, { results: assignmentStats }, { results: recentAssignments }] = await Promise.all([
    db
      .prepare(
        `SELECT b.id, b.name, b.department, b.academic_year, b.section, bs.added_at
         FROM batch_students bs
         JOIN batches b ON b.id = bs.batch_id
         WHERE bs.student_id = ? AND bs.institution_id = ? AND b.status = 'active'`
      )
      .bind(userId, membership.institution_id)
      .all<any>(),
    db
      .prepare(
        `SELECT
           COUNT(ap.id) as total_assignments,
           SUM(CASE WHEN ap.status = 'completed' THEN 1 ELSE 0 END) as completed_assignments,
           SUM(CASE WHEN ap.status = 'overdue' THEN 1 ELSE 0 END) as overdue_assignments,
           COALESCE(SUM(ap.total_problems_count), 0) as total_assigned_problems,
           COALESCE(SUM(ap.solved_problems_count), 0) as completed_assigned_problems
         FROM assignment_progress ap
         JOIN assignments a ON a.id = ap.assignment_id
         WHERE ap.student_id = ? AND a.institution_id = ? AND a.status = 'published'`
      )
      .bind(userId, membership.institution_id)
      .all<any>(),
    db
      .prepare(
        `SELECT a.id, a.title, a.platform, a.due_date, a.is_mandatory,
                ap.status as progress_status, ap.solved_problems_count, ap.total_problems_count
         FROM assignment_progress ap
         JOIN assignments a ON a.id = ap.assignment_id
         WHERE ap.student_id = ? AND a.institution_id = ? AND a.status = 'published'
         ORDER BY a.due_date ASC
         LIMIT 5`
      )
      .bind(userId, membership.institution_id)
      .all<any>()
  ]);

  const stats = (assignmentStats && assignmentStats[0]) || {
    total_assignments: 0,
    completed_assignments: 0,
    overdue_assignments: 0,
    total_assigned_problems: 0,
    completed_assigned_problems: 0
  };

  return c.json({
    success: true,
    data: {
      institution: {
        id: membership.institution_id,
        name: membership.institution_name,
        code: membership.institution_code,
        city: membership.city,
        country: membership.country
      },
      academic_profile: {
        register_number: membership.register_number,
        department: membership.department,
        academic_year: membership.academic_year,
        section: membership.section,
        joined_at: membership.joined_at
      },
      batches: batches || [],
      academic_progress: {
        ...stats,
        completion_pct:
          stats.total_assigned_problems > 0
            ? Math.round((stats.completed_assigned_problems / stats.total_assigned_problems) * 1000) / 10
            : 0
      },
      upcoming_assignments: recentAssignments || []
    }
  });
});

/**
 * GET /api/campus/leaderboard
 * Strictly scoped to the student's active institution.
 */
app.get('/leaderboard', async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const membership = await resolveActiveStudentInstitution(db, userId);
  if (!membership) {
    return c.json({
      success: false,
      error: 'Campus leaderboard is only available for enrolled institutional members.',
      code: 'NOT_ENROLLED'
    }, 403);
  }

  const profService = new ProfessorService(db);
  const data = await profService.getLeaderboard(membership.institution_id, {
    scope: (c.req.query('scope') as any) || 'overall',
    department: c.req.query('department'),
    batchId: c.req.query('batch_id'),
    limit: 50
  });

  return c.json({
    success: true,
    data: {
      institution_name: membership.institution_name,
      institution_code: membership.institution_code,
      ...data
    }
  });
});

export default app;
