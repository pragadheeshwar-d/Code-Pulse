import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, requireProfessorContext, recordAuditLog } from '../middleware/auth';
import { ProfessorService } from '../services/professor';
import { InstitutionalOpsService } from '../services/institutionalOps';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', requireAuth, requireProfessorContext);

const BatchCreateSchema = z.object({
  name: z.string().min(2).max(120),
  department: z.string().min(1).max(80),
  academic_year: z.string().min(1).max(40),
  section: z.string().max(40).optional(),
  description: z.string().max(500).optional()
});

const BatchUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  department: z.string().min(1).max(80).optional(),
  academic_year: z.string().min(1).max(40).optional(),
  section: z.string().max(40).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  status: z.enum(['active', 'archived']).optional()
});

const BatchStudentsSchema = z.object({
  student_ids: z.array(z.string().min(1)).min(1).max(200)
});

const AssignmentProblemSchema = z.object({
  platform: z.enum(['leetcode', 'codechef', 'codeforces', 'geeksforgeeks']),
  external_problem_id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url().optional().or(z.literal('')),
  difficulty: z.string().min(1),
  topic: z.string().optional().nullable(),
  practice_problem_id: z.string().optional().nullable(),
  catalog_problem_id: z.string().optional().nullable()
});

const AssignmentCreateSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
  instructions: z.string().max(4000).optional(),
  platform: z.enum(['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'multi']),
  difficulty: z.enum(['Easy', 'Medium', 'Hard', 'Mixed']).optional(),
  is_mandatory: z.boolean().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  publish: z.boolean().optional(),
  problems: z.array(AssignmentProblemSchema).min(1).max(50),
  batch_ids: z.array(z.string()).optional(),
  student_ids: z.array(z.string()).optional()
});

function getInstId(c: any): string | null {
  return c.get('institutionId') || null;
}

// 1. Overview
app.get('/overview', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.getOverview(instId);
  return c.json({ success: true, data });
});

// 2. Student Management
app.get('/students', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.listStudents(instId, {
    search: c.req.query('search'),
    department: c.req.query('department'),
    academic_year: c.req.query('academic_year'),
    section: c.req.query('section'),
    batch_id: c.req.query('batch_id'),
    activity_status: (c.req.query('activity_status') as any) || 'all',
    page: parseInt(c.req.query('page') || '1', 10) || 1,
    limit: parseInt(c.req.query('limit') || '20', 10) || 20
  });
  return c.json({ success: true, data });
});

app.get('/students/:studentId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const studentId = c.req.param('studentId');
  const service = new ProfessorService(c.env.DB);
  const data = await service.getStudentDetail(instId, studentId);
  if (!data) {
    return c.json({ success: false, error: 'Student not found in your institution' }, 404);
  }
  return c.json({ success: true, data });
});

// 3. Batch Management
app.get('/batches', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.listBatches(instId, {
    search: c.req.query('search'),
    department: c.req.query('department'),
    academic_year: c.req.query('academic_year'),
    status: c.req.query('status')
  });
  return c.json({ success: true, data });
});

app.post('/batches', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const parsed = BatchCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid batch details', details: parsed.error.issues }, 400);
  }
  try {
    const service = new ProfessorService(c.env.DB);
    const batch = await service.createBatch(instId, c.get('userId'), parsed.data);
    await recordAuditLog(c.env.DB, {
      actorId: c.get('userId'),
      actorRole: c.get('userRole'),
      institutionId: instId,
      action: 'BATCH_CREATED',
      targetType: 'batch',
      targetId: batch?.id,
      details: { name: parsed.data.name }
    });
    return c.json({ success: true, data: batch }, 201);
  } catch (err: any) {
    if (String(err.message).includes('UNIQUE')) {
      return c.json({ success: false, error: 'A batch with this name already exists in your institution.' }, 409);
    }
    throw err;
  }
});

app.get('/batches/:batchId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const detail = await service.getBatchDetail(instId, c.req.param('batchId'));
  if (!detail) return c.json({ success: false, error: 'Batch not found in your institution' }, 404);
  return c.json({ success: true, data: detail });
});

app.patch('/batches/:batchId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const parsed = BatchUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid batch update payload', details: parsed.error.issues }, 400);
  }
  const service = new ProfessorService(c.env.DB);
  const updated = await service.updateBatch(instId, c.req.param('batchId'), {
    ...parsed.data,
    section: parsed.data.section ?? undefined,
    description: parsed.data.description ?? undefined
  });
  if (!updated) return c.json({ success: false, error: 'Batch not found' }, 404);
  return c.json({ success: true, data: updated });
});

app.delete('/batches/:batchId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const hard = c.req.query('hard') === 'true';
  const batchId = c.req.param('batchId');
  const service = new ProfessorService(c.env.DB);
  const ok = await service.deleteBatch(instId, batchId, hard);
  if (!ok) return c.json({ success: false, error: 'Batch not found' }, 404);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: hard ? 'BATCH_DELETED' : 'BATCH_ARCHIVED',
    targetType: 'batch',
    targetId: batchId
  });
  return c.json({ success: true, data: { deleted: true } });
});

app.post('/batches/:batchId/students', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const parsed = BatchStudentsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Provide at least one valid student_id' }, 400);
  }
  const service = new ProfessorService(c.env.DB);
  const result = await service.addStudentsToBatch(instId, c.req.param('batchId'), parsed.data.student_ids, c.get('userId'));
  if (!result) return c.json({ success: false, error: 'Batch not found' }, 404);
  return c.json({ success: true, data: result });
});

app.delete('/batches/:batchId/students/:studentId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const ok = await service.removeStudentFromBatch(instId, c.req.param('batchId'), c.req.param('studentId'));
  if (!ok) return c.json({ success: false, error: 'Batch not found' }, 404);
  return c.json({ success: true, data: { removed: true } });
});

// 4. Problem Catalog Search & Assignments
app.get('/problems/search', async (c) => {
  const service = new ProfessorService(c.env.DB);
  const data = await service.searchCatalogProblems({
    platform: c.req.query('platform'),
    difficulty: c.req.query('difficulty'),
    topic: c.req.query('topic'),
    search: c.req.query('search'),
    limit: parseInt(c.req.query('limit') || '25', 10) || 25
  });
  return c.json({ success: true, data });
});

app.get('/assignments', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.listAssignments(instId, {
    status: c.req.query('status'),
    search: c.req.query('search')
  });
  return c.json({ success: true, data });
});

app.post('/assignments', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const parsed = AssignmentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid assignment data', details: parsed.error.issues }, 400);
  }
  const service = new ProfessorService(c.env.DB);
  const data = await service.createAssignment(instId, c.get('userId'), parsed.data);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: parsed.data.publish ? 'ASSIGNMENT_CREATED_AND_PUBLISHED' : 'ASSIGNMENT_DRAFT_CREATED',
    targetType: 'assignment',
    targetId: data?.assignment?.id,
    details: { title: parsed.data.title }
  });
  return c.json({ success: true, data }, 201);
});

app.get('/assignments/:assignmentId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.getAssignmentDetail(instId, c.req.param('assignmentId'));
  if (!data) return c.json({ success: false, error: 'Assignment not found' }, 404);
  return c.json({ success: true, data });
});

app.patch('/assignments/:assignmentId', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const service = new ProfessorService(c.env.DB);
  const res = await service.updateAssignment(instId, c.req.param('assignmentId'), body);
  if (res.error === 'NOT_FOUND') return c.json({ success: false, error: 'Assignment not found' }, 404);
  if (res.error === 'ONLY_DRAFT_EDITABLE') return c.json({ success: false, error: 'Only unpublished draft assignments can be edited.' }, 400);
  return c.json({ success: true, data: res.assignment });
});

app.post('/assignments/:assignmentId/publish', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const assignmentId = c.req.param('assignmentId');
  const service = new ProfessorService(c.env.DB);
  const data = await service.publishAssignment(instId, assignmentId);
  if (!data) return c.json({ success: false, error: 'Assignment not found or cancelled' }, 404);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'ASSIGNMENT_PUBLISHED',
    targetType: 'assignment',
    targetId: assignmentId
  });
  return c.json({ success: true, data });
});

app.post('/assignments/:assignmentId/extend', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (!body.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(body.due_date)) {
    return c.json({ success: false, error: 'Valid due_date (YYYY-MM-DD) is required' }, 400);
  }
  const service = new ProfessorService(c.env.DB);
  const data = await service.extendAssignmentDeadline(instId, c.req.param('assignmentId'), body.due_date);
  if (!data) return c.json({ success: false, error: 'Assignment not found' }, 404);
  return c.json({ success: true, data });
});

app.post('/assignments/:assignmentId/cancel', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const assignmentId = c.req.param('assignmentId');
  const service = new ProfessorService(c.env.DB);
  const ok = await service.cancelAssignment(instId, assignmentId);
  if (!ok) return c.json({ success: false, error: 'Assignment not found' }, 404);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'ASSIGNMENT_CANCELLED',
    targetType: 'assignment',
    targetId: assignmentId
  });
  return c.json({ success: true, data: { cancelled: true } });
});

app.post('/assignments/:assignmentId/sync-progress', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const res = await service.materializeAndSyncAssignmentProgress(instId, c.req.param('assignmentId'));
  if (!res) return c.json({ success: false, error: 'Assignment not found' }, 404);
  const detail = await service.getAssignmentDetail(instId, c.req.param('assignmentId'));
  return c.json({ success: true, data: detail });
});

// 5. Analytics
app.get('/analytics', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.getAnalytics(instId, {
    period: c.req.query('period'),
    startDate: c.req.query('start_date'),
    endDate: c.req.query('end_date'),
    batchId: c.req.query('batch_id'),
    studentId: c.req.query('student_id')
  });
  if (!data) return c.json({ success: false, error: 'Invalid student or batch scope for this institution' }, 404);
  return c.json({ success: true, data });
});

// 6. Leaderboard
app.get('/leaderboard', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.getLeaderboard(instId, {
    scope: (c.req.query('scope') as any) || 'overall',
    department: c.req.query('department'),
    batchId: c.req.query('batch_id'),
    assignmentId: c.req.query('assignment_id'),
    limit: parseInt(c.req.query('limit') || '50', 10) || 50
  });
  return c.json({ success: true, data });
});

// 7. Reports
app.get('/reports', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const type = (c.req.query('type') as any) || 'institution';
  const format = c.req.query('format') || 'json';
  const service = new ProfessorService(c.env.DB);
  const report = await service.generateReport(instId, {
    type,
    studentId: c.req.query('student_id'),
    batchId: c.req.query('batch_id'),
    assignmentId: c.req.query('assignment_id'),
    month: c.req.query('month')
  });
  if (!report) return c.json({ success: false, error: 'Report target not found in your institution' }, 404);

  if (format === 'csv') {
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="codepulse-${type}-report.csv"`);
    return c.body(report.csv);
  }

  return c.json({ success: true, data: report });
});

// 8. Settings
app.get('/settings', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const service = new ProfessorService(c.env.DB);
  const data = await service.getSettings(instId, c.get('userId'));
  return c.json({ success: true, data });
});

app.patch('/settings', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const service = new ProfessorService(c.env.DB);
  const data = await service.updateSettings(instId, c.get('userId'), body);
  return c.json({ success: true, data });
});

// 9. Existing User Lookup, Enrollment & Invitations
app.get('/users/lookup', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const email = c.req.query('email') || '';
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.lookupUserByEmail(instId, email);
  return c.json({ success: true, data });
});

app.post('/students/add-existing', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (!body.email || !body.register_number || !body.department || !body.academic_year) {
    return c.json({ success: false, error: 'email, register_number, department, and academic_year are required.' }, 400);
  }
  const ops = new InstitutionalOpsService(c.env.DB);
  const res = await ops.addExistingStudent(instId, c.get('userId'), body);
  if ('error' in res) return c.json({ success: false, error: res.error }, res.status as any);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'PROFESSOR_ADDED_EXISTING_STUDENT',
    targetType: 'user',
    targetId: res.student?.id,
    details: { email: body.email, register_number: body.register_number }
  });
  return c.json({ success: true, data: res });
});

app.post('/students/invite', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (!body.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) {
    return c.json({ success: false, error: 'Valid email address is required.' }, 400);
  }
  const origin = (() => {
    try { return new URL(c.req.url).origin; } catch { return c.env.FRONTEND_URL || 'https://codepulse.praga.workers.dev'; }
  })();
  const ops = new InstitutionalOpsService(c.env.DB);
  const res = await ops.inviteStudent(instId, c.get('userId'), {
    ...body,
    origin,
    emailConfig: {
      apiKey: c.env.BREVO_API_KEY,
      from: c.env.BREVO_FROM_EMAIL,
      fromName: c.env.BREVO_FROM_NAME
    }
  });
  if ('error' in res) return c.json({ success: false, error: res.error }, res.status as any);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'PROFESSOR_INVITED_STUDENT',
    targetType: 'invite',
    targetId: res.invite_id,
    details: { email: res.email }
  });
  return c.json({ success: true, data: res }, 201);
});

app.get('/invites', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.listInvites(instId);
  return c.json({ success: true, data });
});

// 10. Student Transfer (within institution)
app.post('/students/:studentId/transfer', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const ops = new InstitutionalOpsService(c.env.DB);
  const res = await ops.transferStudent(c.get('userId'), c.get('userRole'), instId, c.req.param('studentId'), body);
  if ('error' in res) return c.json({ success: false, error: res.error }, res.status as any);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'STUDENT_TRANSFERRED',
    targetType: 'user',
    targetId: c.req.param('studentId'),
    details: body
  });
  return c.json({ success: true, data: res });
});

// 11. Join Request Approvals
app.get('/join-requests', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.listJoinRequests(instId, c.req.query('status') || 'pending');
  return c.json({ success: true, data });
});

app.post('/join-requests/:requestId/review', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (body.decision !== 'approved' && body.decision !== 'rejected') {
    return c.json({ success: false, error: 'decision must be "approved" or "rejected"' }, 400);
  }
  const ops = new InstitutionalOpsService(c.env.DB);
  const res = await ops.reviewJoinRequest(instId, c.req.param('requestId'), c.get('userId'), body.decision, body.reason);
  if ('error' in res) return c.json({ success: false, error: res.error }, res.status as any);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: body.decision === 'approved' ? 'JOIN_REQUEST_APPROVED' : 'JOIN_REQUEST_REJECTED',
    targetType: 'join_request',
    targetId: c.req.param('requestId')
  });
  return c.json({ success: true, data: res });
});

// 12. Bulk CSV Student Enrollment
app.post('/csv/preview', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return c.json({ success: false, error: 'Provide parsed CSV rows to preview.' }, 400);
  }
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.validateCsvRows(instId, body.rows.slice(0, 500));
  return c.json({ success: true, data });
});

app.post('/csv/confirm', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const body = await c.req.json().catch(() => ({}));
  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return c.json({ success: false, error: 'Provide parsed CSV rows to import.' }, 400);
  }
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.confirmCsvEnrollment(instId, c.get('userId'), body.filename || 'students.csv', body.rows.slice(0, 500));
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'CSV_BULK_ENROLLMENT',
    targetType: 'import_job',
    targetId: data.job_id,
    details: { total_rows: data.total_rows, success_count: data.success_count, failure_count: data.failure_count }
  });
  return c.json({ success: true, data });
});

app.get('/csv/jobs', async (c) => {
  const instId = getInstId(c);
  if (!instId) return c.json({ success: false, error: 'No institution context' }, 400);
  const ops = new InstitutionalOpsService(c.env.DB);
  const data = await ops.listImportJobs(instId);
  return c.json({ success: true, data });
});

export default app;
