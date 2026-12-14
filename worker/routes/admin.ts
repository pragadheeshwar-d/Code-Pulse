import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, requireSuperAdmin, recordAuditLog } from '../middleware/auth';
import { AdminService } from '../services/admin';
import { EnrollmentService } from '../services/enrollment';
import { InstitutionalOpsService } from '../services/institutionalOps';
import { PracticeService } from '../services/practice';
import { CatalogSyncService, CatalogPlatform } from '../services/catalogSync';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.use('*', requireAuth, requireSuperAdmin);

const InstitutionSchema = z.object({
  name: z.string().min(2).max(160),
  code: z.string().min(2).max(32),
  domain: z.string().max(120).optional(),
  city: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  country: z.string().max(80).optional()
});

app.get('/institutions', async (c) => {
  const service = new AdminService(c.env.DB);
  const data = await service.listInstitutions();
  return c.json({ success: true, data });
});

app.post('/institutions', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = InstitutionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid institution details', details: parsed.error.issues }, 400);
  }
  try {
    const service = new AdminService(c.env.DB);
    const inst = await service.createInstitution(c.get('userId'), parsed.data);
    await recordAuditLog(c.env.DB, {
      actorId: c.get('userId'),
      actorRole: c.get('userRole'),
      institutionId: inst?.id,
      action: 'INSTITUTION_CREATED',
      targetType: 'institution',
      targetId: inst?.id,
      details: { name: parsed.data.name, code: parsed.data.code }
    });
    return c.json({ success: true, data: inst }, 201);
  } catch (err: any) {
    if (String(err.message).includes('UNIQUE')) {
      return c.json({ success: false, error: 'Institution code already exists.' }, 409);
    }
    throw err;
  }
});

app.get('/institutions/:id', async (c) => {
  const service = new AdminService(c.env.DB);
  const data = await service.getInstitutionDetail(c.req.param('id'));
  if (!data) return c.json({ success: false, error: 'Institution not found' }, 404);
  return c.json({ success: true, data });
});

app.patch('/institutions/:id', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const service = new AdminService(c.env.DB);
  const updated = await service.updateInstitution(c.req.param('id'), body);
  if (!updated) return c.json({ success: false, error: 'Institution not found' }, 404);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: updated.id,
    action: 'INSTITUTION_UPDATED',
    targetType: 'institution',
    targetId: updated.id
  });
  return c.json({ success: true, data: updated });
});

app.post('/institutions/:id/professors', async (c) => {
  const instId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  if (!body.user_id && !body.email) {
    return c.json({ success: false, error: 'Provide user_id or email to assign Professor.' }, 400);
  }
  const service = new AdminService(c.env.DB);
  const res = await service.assignProfessor(instId, body);
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'PROFESSOR_ASSIGNED',
    targetType: 'user',
    targetId: res.user.id,
    details: { email: res.user.email }
  });
  return c.json({ success: true, data: res.user });
});

app.delete('/institutions/:id/professors/:userId', async (c) => {
  const instId = c.req.param('id');
  const targetUserId = c.req.param('userId');
  const service = new AdminService(c.env.DB);
  const res = await service.revokeProfessor(instId, targetUserId);
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'PROFESSOR_REVOKED',
    targetType: 'user',
    targetId: targetUserId
  });
  return c.json({ success: true, data: res });
});

app.post('/institutions/:id/students', async (c) => {
  const instId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  if (!body.user_id && !body.email) {
    return c.json({ success: false, error: 'Provide user_id or email to assign student.' }, 400);
  }
  const service = new AdminService(c.env.DB);
  const res = await service.assignStudent(instId, body);
  if ('error' in res) {
    return c.json({ success: false, error: res.error }, res.status as any);
  }
  return c.json({ success: true, data: res.user });
});

app.get('/users/search', async (c) => {
  const q = c.req.query('q') || '';
  if (!q.trim()) return c.json({ success: true, data: [] });
  const service = new AdminService(c.env.DB);
  const data = await service.searchUsers(q);
  return c.json({ success: true, data });
});

app.get('/audit-logs', async (c) => {
  const service = new AdminService(c.env.DB);
  const data = await service.listAuditLogs(c.req.query('institution_id'), 50);
  return c.json({ success: true, data });
});

app.post('/institutions/:id/join-code', async (c) => {
  const instId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const expiresInDays = typeof body.expires_in_days === 'number' ? body.expires_in_days : undefined;
  const service = new EnrollmentService(c.env.DB);
  const data = await service.generateJoinCode(instId, expiresInDays);
  if (!data) return c.json({ success: false, error: 'Institution not found' }, 404);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: instId,
    action: 'JOIN_CODE_GENERATED',
    targetType: 'institution',
    targetId: instId,
    details: { hint: data.join_code_hint, expires_at: data.expires_at }
  });
  return c.json({ success: true, data });
});

app.get('/join-requests', async (c) => {
  const instId = c.req.query('institution_id');
  const status = c.req.query('status') || 'pending';
  const ops = new InstitutionalOpsService(c.env.DB);
  if (instId) {
    const data = await ops.listJoinRequests(instId, status);
    return c.json({ success: true, data });
  }
  const { results } = await c.env.DB.prepare(
    `SELECT r.*, u.name as student_name, u.email as student_email, i.name as institution_name, i.code as institution_code
     FROM institution_join_requests r
     JOIN users u ON u.id = r.user_id
     JOIN institutions i ON i.id = r.institution_id
     WHERE (? = 'all' OR r.status = ?)
     ORDER BY r.created_at DESC
     LIMIT 100`
  ).bind(status, status).all<any>();
  return c.json({ success: true, data: results || [] });
});

app.post('/institutions/:id/join-requests/:requestId/review', async (c) => {
  const instId = c.req.param('id');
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
    action: body.decision === 'approved' ? 'ADMIN_JOIN_REQUEST_APPROVED' : 'ADMIN_JOIN_REQUEST_REJECTED',
    targetType: 'join_request',
    targetId: c.req.param('requestId')
  });
  return c.json({ success: true, data: res });
});

app.post('/students/:studentId/transfer', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!body.from_institution_id) {
    return c.json({ success: false, error: 'from_institution_id is required' }, 400);
  }
  const ops = new InstitutionalOpsService(c.env.DB);
  const res = await ops.transferStudent(
    c.get('userId'),
    c.get('userRole'),
    body.from_institution_id,
    c.req.param('studentId'),
    body
  );
  if ('error' in res) return c.json({ success: false, error: res.error }, res.status as any);
  await recordAuditLog(c.env.DB, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    institutionId: res.to_institution_id,
    action: 'ADMIN_STUDENT_TRANSFERRED',
    targetType: 'user',
    targetId: c.req.param('studentId'),
    details: body
  });
  return c.json({ success: true, data: res });
});

app.get('/users', async (c) => {
  const service = new AdminService(c.env.DB);
  const data = await service.listUsers({
    role: c.req.query('role'),
    search: c.req.query('search'),
    page: parseInt(c.req.query('page') || '1', 10) || 1,
    limit: parseInt(c.req.query('limit') || '25', 10) || 25
  });
  return c.json({ success: true, data });
});

app.get('/system-health', async (c) => {
  const service = new AdminService(c.env.DB);
  const data = await service.getSystemHealth();
  return c.json({ success: true, data });
});

app.post('/catalog/sync', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const platform = (body.platform || 'all') as CatalogPlatform | 'all';
  const db = c.env.DB;
  await new PracticeService(db).ensureCatalogSeeded();
  const syncService = new CatalogSyncService(db);

  const targets: CatalogPlatform[] =
    platform === 'all' ? ['leetcode', 'codeforces', 'codechef', 'geeksforgeeks', 'atcoder'] : [platform];

  const results: any[] = [];
  for (const p of targets) {
    const startedAt = new Date().toISOString();
    const logId = `cslog_${crypto.randomUUID()}`;
    let attempt = 0;
    let lastErr: any = null;
    let res: any = null;

    // Retry with exponential backoff (up to 2 attempts per platform, isolated per platform)
    while (attempt < 2) {
      attempt++;
      try {
        res = await syncService.syncPlatform(p);
        lastErr = null;
        break;
      } catch (err: any) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise(r => setTimeout(r, 400 * attempt));
        }
      }
    }

    const completedAt = new Date().toISOString();
    await db.prepare(
      `INSERT INTO catalog_sync_logs (id, platform, sync_mode, status, problems_upserted, pages_processed, failed_pages, started_at, completed_at, error_message)
       VALUES (?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      logId,
      p,
      lastErr ? 'failed' : (res?.status || 'completed'),
      res?.upserted || 0,
      res?.pagesProcessed || 0,
      lastErr ? 1 : 0,
      startedAt,
      completedAt,
      lastErr ? String(lastErr?.message || lastErr) : null
    ).run().catch(() => {});

    results.push(lastErr ? { platform: p, status: 'failed', error: String(lastErr?.message || lastErr) } : res);
  }

  await recordAuditLog(db, {
    actorId: c.get('userId'),
    actorRole: c.get('userRole'),
    action: 'ADMIN_CATALOG_SYNC_TRIGGERED',
    targetType: 'catalog',
    targetId: platform,
    details: { results }
  });

  const health = await new AdminService(db).getSystemHealth();
  return c.json({ success: true, data: { results, health } });
});

export default app;
