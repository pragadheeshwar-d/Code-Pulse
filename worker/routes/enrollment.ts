import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, recordAuditLog } from '../middleware/auth';
import { EnrollmentService } from '../services/enrollment';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', requireAuth);

const ValidateCodeSchema = z.object({
  join_code: z.string().min(4).max(32)
});

const RequestEnrollmentSchema = z.object({
  join_method: z.enum(['join_code', 'verified_email']),
  join_code: z.string().optional(),
  institution_id: z.string().optional(),
  register_number: z.string().min(2).max(40),
  department: z.string().min(1).max(80),
  academic_year: z.string().min(1).max(40),
  section: z.string().max(20).optional()
});

app.get('/status', async (c) => {
  const service = new EnrollmentService(c.env.DB);
  const data = await service.getMyMembershipStatus(c.get('userId'));
  return c.json({ success: true, data });
});

app.post('/validate-code', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = ValidateCodeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Enter a valid join code.' }, 400);
  }
  const service = new EnrollmentService(c.env.DB);
  const res = await service.validateJoinCode(c.get('userId'), parsed.data.join_code);
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  return c.json({ success: true, data: res });
});

app.post('/request', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = RequestEnrollmentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'All required academic fields must be filled.', details: parsed.error.issues }, 400);
  }
  const service = new EnrollmentService(c.env.DB);
  const res = await service.requestEnrollment(c.get('userId'), parsed.data);
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: res.institution?.id || null,
    action: ('enrolled' in res && res.enrolled) ? 'STUDENT_SELF_ENROLLED' : 'STUDENT_JOIN_REQUESTED',
    targetType: 'user',
    targetId: c.get('userId'),
    details: { method: parsed.data.join_method, register_number: parsed.data.register_number }
  });
  return c.json({ success: true, data: res });
});

app.post('/requests/:id/cancel', async (c) => {
  const service = new EnrollmentService(c.env.DB);
  const ok = await service.cancelJoinRequest(c.get('userId'), c.req.param('id'));
  if (!ok) return c.json({ success: false, error: 'Pending request not found' }, 404);
  return c.json({ success: true, data: { cancelled: true } });
});

app.post('/leave', async (c) => {
  const service = new EnrollmentService(c.env.DB);
  const res = await service.leaveInstitution(c.get('userId'));
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: res.institution_id,
    action: 'STUDENT_LEFT_INSTITUTION',
    targetType: 'user',
    targetId: c.get('userId')
  });
  return c.json({ success: true, data: res });
});

app.post('/accept-invite', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.token) return c.json({ success: false, error: 'Invite token is required' }, 400);
  const service = new EnrollmentService(c.env.DB);
  const res = await service.acceptInvite(c.get('userId'), String(body.token));
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: res.institution?.id || null,
    action: 'STUDENT_ACCEPTED_INVITE',
    targetType: 'user',
    targetId: c.get('userId')
  });
  return c.json({ success: true, data: res });
});

export default app;
