import { Router, Response } from 'express';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import { AuthenticatedRequest, requireAuth, requireRecentReauth, requireRole } from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { layeredCache } from '../cache/layered-cache.js';
import { getRuntimeMetrics } from '../utils/runtimeMetrics.js';
import { getSyncPolicyConfig } from '../config/sync-policy.js';
import { platformCircuitBreaker } from '../collectors/circuit-breaker.js';
import { syncJobService } from '../services/syncJob.service.js';
import { runBalancedRetention } from '../services/retention.service.js';
import {
  PLATFORM_EVIDENCE_CAPABILITY_MATRIX,
  escapeCsvCell,
  makeEntityId
} from '../services/evaluation.service.js';
import { ALL_SUPPORTED_PLATFORMS } from '../types/index.js';

const router = Router();

const PROTECTED_POLICY_KEYS = new Set([
  'ENABLE_AUTO_SYNC',
  'SYNC_COOLDOWN_HOURS',
  'MAX_USER_SYNCS_PER_DAY',
  'REQUIRE_AUTH',
  'ENABLE_AUDIT_LOG'
]);

const ALLOWED_EDITABLE_CONFIG_KEYS: Record<string, { type: 'number' | 'boolean' | 'string'; min?: number; max?: number }> = {
  MAINTENANCE_BANNER: { type: 'string' },
  DEFAULT_LEADERBOARD_PAGE_SIZE: { type: 'number', min: 10, max: 100 },
  ALLOW_PUBLIC_PROFILES: { type: 'boolean' }
};

async function recordAdminAudit(params: {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  institutionId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown>;
  outcome?: 'success' | 'denied' | 'failed';
}): Promise<void> {
  if (!isPostgresEnabled()) return;
  await postgresAdapter.query(
    `INSERT INTO audit_logs (id, institution_id, actor_user_id, actor_role, action, target_type, target_id, reason, details, outcome, created_at)
     VALUES ($1, $2, $3, 'super_admin', $4, $5, $6, $7, $8, $9, NOW())`,
    [
      makeEntityId('aud'),
      params.institutionId ?? null,
      params.actorUserId,
      params.action,
      params.targetType,
      params.targetId,
      params.reason ?? null,
      JSON.stringify(params.details ?? {}),
      params.outcome ?? 'success'
    ]
  );
}

async function recordSecurityEvent(params: {
  eventType: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  actorUserId?: string | null;
  targetUserId?: string | null;
  institutionId?: string | null;
  ipAddress?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  if (!isPostgresEnabled()) return;
  await postgresAdapter.query(
    `INSERT INTO security_events (id, event_type, severity, actor_user_id, target_user_id, institution_id, ip_address, details, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
    [
      makeEntityId('sec'),
      params.eventType,
      params.severity ?? 'medium',
      params.actorUserId ?? null,
      params.targetUserId ?? null,
      params.institutionId ?? null,
      params.ipAddress ?? null,
      JSON.stringify(params.details ?? {})
    ]
  );
}

// ============================================================================
// CONSOLIDATED SUPER ADMIN DASHBOARD SUMMARY
// ============================================================================
router.get('/admin/dashboard/summary', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const summaryRes = await postgresAdapter.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS total_users,
        (SELECT COUNT(*)::int FROM users WHERE COALESCE(account_status, 'active') = 'active') AS active_users,
        (SELECT COUNT(*)::int FROM users WHERE role = 'student') AS total_students,
        (SELECT COUNT(*)::int FROM users WHERE role = 'professor') AS total_professors,
        (SELECT COUNT(DISTINCT user_id)::int FROM institution_members WHERE role IN ('admin', 'institution_admin') AND status = 'active') AS total_institution_admins,
        (SELECT COUNT(DISTINCT user_id)::int FROM institution_members WHERE role = 'student' AND status = 'active') AS enrolled_students,
        (SELECT COUNT(*)::int FROM institutions WHERE COALESCE(status, 'active') = 'active') AS active_institutions,
        (SELECT COUNT(*)::int FROM institutions WHERE status = 'suspended') AS suspended_institutions,
        (SELECT COUNT(*)::int FROM institutions WHERE status = 'archived') AS archived_institutions,
        (SELECT COUNT(*)::int FROM platform_accounts WHERE connection_status = 'connected' AND is_verified = 1) AS verified_platform_accounts,
        (SELECT COUNT(*)::int FROM sync_jobs WHERE status IN ('queued', 'running')) AS queue_depth,
        (SELECT COUNT(*)::int FROM sync_jobs WHERE status = 'completed') AS completed_sync_jobs,
        (SELECT COUNT(*)::int FROM sync_jobs WHERE status = 'failed') AS failed_sync_jobs,
        (SELECT COUNT(*)::int FROM assignment_evaluations WHERE status = 'MANUAL_REVIEW_REQUIRED') AS pending_evaluations
    `);
    const m = summaryRes.rows[0] as any;
    const [secRes, audRes] = await Promise.all([
      postgresAdapter.query(`SELECT * FROM security_events ORDER BY created_at DESC LIMIT 5`),
      postgresAdapter.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 5`)
    ]);
    const metrics = getRuntimeMetrics();
    res.json({
      success: true,
      data: {
        users: {
          total: Number(m.total_users || 0),
          active: Number(m.active_users || 0),
          students: Number(m.total_students || 0),
          independent_students: Math.max(0, Number(m.total_students || 0) - Number(m.enrolled_students || 0)),
          enrolled_students: Number(m.enrolled_students || 0),
          professors: Number(m.total_professors || 0),
          institution_admins: Number(m.total_institution_admins || 0)
        },
        institutions: {
          active: Number(m.active_institutions || 0),
          suspended: Number(m.suspended_institutions || 0),
          archived: Number(m.archived_institutions || 0)
        },
        sync: {
          verified_platform_accounts: Number(m.verified_platform_accounts || 0),
          queue_depth: Number(m.queue_depth || 0),
          completed_jobs: Number(m.completed_sync_jobs || 0),
          failed_jobs: Number(m.failed_sync_jobs || 0),
          pending_evaluations: Number(m.pending_evaluations || 0)
        },
        runtime: {
          uptimeSeconds: metrics.uptimeSeconds,
          memoryMb: metrics.memoryMb,
          database: metrics.database,
          cache: metrics.cache
        },
        recent_security_events: secRes.rows,
        recent_audit_logs: audRes.rows
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// INSTITUTION LIFECYCLE (ACTIVE | SUSPENDED | ARCHIVED)
// ============================================================================
router.patch('/admin/institutions/:id/lifecycle', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const instId = String(req.params.id);
    const nextStatus = String(req.body?.status || '').toLowerCase();
    const reason = String(req.body?.reason || '').trim();
    if (!['active', 'suspended', 'archived'].includes(nextStatus)) {
      res.status(400).json({ success: false, error: 'Status must be active, suspended, or archived.' });
      return;
    }
    if (!reason) {
      res.status(400).json({ success: false, error: 'Administrative reason is required.' });
      return;
    }

    const updated = await postgresAdapter.withTransaction(async (client) => {
      const upd = await client.query(
        `UPDATE institutions
         SET status = $2,
             suspended_reason = CASE WHEN $2 = 'active' THEN NULL ELSE $3 END,
             enrollment_enabled = CASE WHEN $2 = 'active' THEN 1 ELSE 0 END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [instId, nextStatus, reason]
      );
      if ((upd.rowCount ?? 0) === 0) return null;
      await layeredCache.bumpScopeVersion(`institution:${instId}`, client);
      await layeredCache.bumpScopeVersion(`campus:${instId}`, client);
      return upd.rows[0];
    });
    if (!updated) {
      res.status(404).json({ success: false, error: 'Institution not found.' });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: `INSTITUTION_STATUS_${nextStatus.toUpperCase()}`,
      targetType: 'institution',
      targetId: instId,
      institutionId: instId,
      reason,
      details: { status: nextStatus }
    });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// USER LIFECYCLE, SESSION REVOCATION & SAFE ROLE MANAGEMENT
// ============================================================================
router.post('/admin/users/:id/suspend', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = String(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ success: false, error: 'Suspension reason is required.' });
      return;
    }
    if (targetId === req.userId) {
      res.status(400).json({ success: false, error: 'Administrators cannot suspend their own account.' });
      return;
    }

    const result = await postgresAdapter.withTransaction(async (client) => {
      const target = (await client.query<{ id: string; role: string }>(`SELECT id, role FROM users WHERE id = $1 FOR UPDATE`, [targetId])).rows[0];
      if (!target) return { ok: false as const, status: 404, error: 'User not found.' };
      if (target.role === 'super_admin') {
        const cnt = (await client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM users WHERE role = 'super_admin' AND COALESCE(account_status, 'active') = 'active'`)).rows[0]?.c || 0;
        if (cnt <= 1) {
          return { ok: false as const, status: 409, error: 'Cannot suspend the last active Super Admin.' };
        }
      }
      const upd = (
        await client.query(
          `UPDATE users SET account_status = 'suspended', suspended_reason = $2, suspended_at = NOW(), updated_at = NOW()
           WHERE id = $1 RETURNING id, name, email, role, account_status, suspended_reason, suspended_at`,
          [targetId, reason]
        )
      ).rows[0];
      await client.query(`DELETE FROM "session" WHERE "userId" = $1`, [targetId]);
      await layeredCache.bumpScopeVersion(`student:${targetId}`, client);
      return { ok: true as const, user: upd };
    });

    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'SUSPEND_USER',
      targetType: 'user',
      targetId,
      reason
    });
    await recordSecurityEvent({
      eventType: 'USER_SUSPENDED',
      severity: 'high',
      actorUserId: req.userId!,
      targetUserId: targetId,
      details: { reason }
    });
    res.json({ success: true, data: result.user });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/users/:id/restore', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = String(req.params.id);
    const reason = String(req.body?.reason || 'Account restored by administrator').trim();
    const upd = (
      await postgresAdapter.query(
        `UPDATE users SET account_status = 'active', suspended_reason = NULL, suspended_at = NULL, updated_at = NOW()
         WHERE id = $1 RETURNING id, name, email, role, account_status`,
        [targetId]
      )
    ).rows[0];
    if (!upd) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }
    await layeredCache.bumpScopeVersion(`student:${targetId}`);
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'RESTORE_USER',
      targetType: 'user',
      targetId,
      reason
    });
    res.json({ success: true, data: upd });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/users/:id/revoke-sessions', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = String(req.params.id);
    const reason = String(req.body?.reason || 'Session revocation by administrator').trim();
    const del = await postgresAdapter.query(`DELETE FROM "session" WHERE "userId" = $1`, [targetId]);
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'REVOKE_USER_SESSIONS',
      targetType: 'user',
      targetId,
      reason,
      details: { sessionsRevoked: del.rowCount ?? 0 }
    });
    await recordSecurityEvent({
      eventType: 'SESSIONS_REVOKED',
      severity: 'medium',
      actorUserId: req.userId!,
      targetUserId: targetId,
      details: { sessionsRevoked: del.rowCount ?? 0 }
    });
    res.json({ success: true, data: { sessionsRevoked: del.rowCount ?? 0 } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/admin/users/:id/role-safe', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetId = String(req.params.id);
    const nextRole = String(req.body?.role || '').trim();
    const reason = String(req.body?.reason || 'Role updated by Super Admin').trim();
    if (!['student', 'professor', 'admin', 'super_admin'].includes(nextRole)) {
      res.status(400).json({ success: false, error: 'Invalid role.' });
      return;
    }
    if (targetId === req.userId && nextRole !== 'super_admin') {
      res.status(400).json({ success: false, error: 'Cannot demote your own Super Admin account.' });
      return;
    }

    const result = await postgresAdapter.withTransaction(async (client) => {
      const curr = (await client.query<{ id: string; role: string }>(`SELECT id, role FROM users WHERE id = $1 FOR UPDATE`, [targetId])).rows[0];
      if (!curr) return { ok: false as const, status: 404, error: 'User not found.' };
      if (curr.role === 'super_admin' && nextRole !== 'super_admin') {
        const cnt = (await client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM users WHERE role = 'super_admin' AND COALESCE(account_status, 'active') = 'active'`)).rows[0]?.c || 0;
        if (cnt <= 1) {
          return { ok: false as const, status: 409, error: 'Cannot demote the last active Super Admin.' };
        }
      }
      const upd = (await client.query(`UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1 RETURNING id, name, email, role`, [targetId, nextRole])).rows[0];
      await client.query(`DELETE FROM "session" WHERE "userId" = $1`, [targetId]);
      await layeredCache.bumpScopeVersion(`student:${targetId}`, client);
      return { ok: true as const, user: upd, previousRole: curr.role };
    });

    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'UPDATE_USER_ROLE',
      targetType: 'user',
      targetId,
      reason,
      details: { previousRole: result.previousRole, newRole: nextRole }
    });
    res.json({ success: true, data: result.user });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// INSTITUTION ADMIN ASSIGNMENT (with Last-Admin Protection)
// ============================================================================
router.post('/admin/institutions/:id/assign-admin', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const instId = String(req.params.id);
    const targetUserId = String(req.body?.user_id || '').trim();
    if (!targetUserId) {
      res.status(400).json({ success: false, error: 'user_id is required.' });
      return;
    }
    const mem = await postgresAdapter.withTransaction(async (client) => {
      const u = (await client.query<{ id: string; role: string }>(`SELECT id, role FROM users WHERE id = $1`, [targetUserId])).rows[0];
      if (!u) return null;
      if (u.role === 'student') {
        await client.query(`UPDATE users SET role = 'professor', updated_at = NOW() WHERE id = $1`, [targetUserId]);
      }
      const inserted = (
        await client.query(
          `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'admin', 'active', NOW(), NOW())
           ON CONFLICT (institution_id, user_id) DO UPDATE SET role = 'admin', status = 'active', updated_at = NOW()
           RETURNING *`,
          [makeEntityId('mem'), instId, targetUserId]
        )
      ).rows[0];
      await layeredCache.bumpScopeVersion(`institution:${instId}`, client);
      return inserted;
    });
    if (!mem) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'ASSIGN_INSTITUTION_ADMIN',
      targetType: 'institution_member',
      targetId: mem.id,
      institutionId: instId,
      details: { userId: targetUserId }
    });
    res.status(201).json({ success: true, data: mem });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.delete('/admin/institutions/:id/admins/:userId', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const instId = String(req.params.id);
    const targetUserId = String(req.params.userId);
    const result = await postgresAdapter.withTransaction(async (client) => {
      const admins = await client.query<{ user_id: string }>(
        `SELECT user_id FROM institution_members WHERE institution_id = $1 AND role IN ('admin', 'institution_admin') AND status = 'active' FOR UPDATE`,
        [instId]
      );
      if (!admins.rows.some((r) => r.user_id === targetUserId)) {
        return { ok: false as const, status: 404, error: 'Institution Admin membership not found.' };
      }
      if (admins.rows.length <= 1) {
        return { ok: false as const, status: 409, error: 'Cannot remove the last active Institution Admin.' };
      }
      await client.query(
        `UPDATE institution_members SET role = 'professor', updated_at = NOW() WHERE institution_id = $1 AND user_id = $2`,
        [instId, targetUserId]
      );
      await layeredCache.bumpScopeVersion(`institution:${instId}`, client);
      return { ok: true as const };
    });
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'REVOKE_INSTITUTION_ADMIN',
      targetType: 'institution_member',
      targetId: targetUserId,
      institutionId: instId
    });
    res.json({ success: true, data: { revoked: true } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// SYNCHRONIZATION MONITORING & SAFE RECOVERY (No Force-Sync-All)
// ============================================================================
router.get('/admin/sync/jobs', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = req.query.status ? String(req.query.status) : null;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const page = Math.max(1, Number(req.query.page || 1));
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const where = status ? (params.push(status), `WHERE j.status = $1`) : '';
    const countRes = await postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM sync_jobs j ${where}`, params);
    const rows = (
      await postgresAdapter.query(
        `SELECT j.id, j.user_id, j.status, j.request_type, j.triggered_platform, j.requested_at, j.started_at,
                j.completed_at, j.attempts, j.worker_node_id, j.lease_expires_at, j.error_message
         FROM sync_jobs j ${where}
         ORDER BY j.requested_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      )
    ).rows;
    res.json({
      success: true,
      data: { jobs: rows, total: Number(countRes.rows[0]?.c || 0), page, limit }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/sync/policy', requireAuth, requireRole('super_admin'), async (_req: AuthenticatedRequest, res: Response) => {
  const policy = getSyncPolicyConfig();
  res.json({ success: true, data: policy });
});

router.post('/admin/sync/jobs/:jobId/recover', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jobId = String(req.params.jobId);
    const reason = String(req.body?.reason || 'Manual recovery triggered by Super Admin').trim();
    const job = (
      await postgresAdapter.query<{ id: string; user_id: string; status: string }>(
        `SELECT id, user_id, status FROM sync_jobs WHERE id = $1`,
        [jobId]
      )
    ).rows[0];
    if (!job) {
      res.status(404).json({ success: false, error: 'Sync job not found.' });
      return;
    }
    if (job.status === 'completed') {
      res.status(409).json({ success: false, error: 'Completed jobs cannot be recovered.' });
      return;
    }
    await postgresAdapter.query(
      `UPDATE sync_jobs SET status = 'queued', lease_expires_at = NULL, error_message = NULL WHERE id = $1 AND status IN ('running', 'failed')`,
      [jobId]
    );
    await syncJobService.recoverExpiredJobs(5);
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'RECOVER_SYNC_JOB',
      targetType: 'sync_job',
      targetId: jobId,
      reason
    });
    res.json({ success: true, data: { recovered: true, jobId } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.post('/admin/sync/jobs/:jobId/cancel', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jobId = String(req.params.jobId);
    const reason = String(req.body?.reason || 'Cancelled by Super Admin').trim();
    const upd = await postgresAdapter.query(
      `UPDATE sync_jobs SET status = 'failed', error_message = $2, completed_at = NOW(), lease_expires_at = NULL
       WHERE id = $1 AND status = 'queued' RETURNING id`,
      [jobId, `Cancelled by admin: ${reason}`]
    );
    if ((upd.rowCount ?? 0) === 0) {
      res.status(409).json({ success: false, error: 'Only queued jobs can be safely cancelled.' });
      return;
    }
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'CANCEL_SYNC_JOB',
      targetType: 'sync_job',
      targetId: jobId,
      reason
    });
    res.json({ success: true, data: { cancelled: true, jobId } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// PLATFORM INTEGRATIONS, INFRASTRUCTURE, DATABASE & CACHE MONITORING
// ============================================================================
router.get('/admin/integrations/status', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [accRes, logRes, cbRes] = await Promise.all([
      postgresAdapter.query<{ platform: string; verified_count: number }>(
        `SELECT platform, COUNT(*)::int AS verified_count FROM platform_accounts WHERE connection_status = 'connected' AND is_verified = 1 GROUP BY platform`
      ),
      postgresAdapter.query<{ platform: string; status: string; cnt: number }>(
        `SELECT platform, status, COUNT(*)::int AS cnt FROM sync_logs GROUP BY platform, status`
      ),
      postgresAdapter.query<{ platform: string; state: string; retry_after_until: string | null }>(
        `SELECT platform, state, retry_after_until FROM platform_circuit_breakers`
      )
    ]);

    const accMap = new Map(accRes.rows.map((r) => [r.platform, Number(r.verified_count)]));
    const cbMap = new Map(cbRes.rows.map((r) => [r.platform, r]));
    const integrations = await Promise.all(
      ALL_SUPPORTED_PLATFORMS.map(async (p) => {
        const localCb = await platformCircuitBreaker.canExecute(p);
        const dbCb = cbMap.get(p);
        const successCount = logRes.rows.filter((r) => r.platform === p && r.status === 'success').reduce((a, b) => a + Number(b.cnt), 0);
        const failureCount = logRes.rows.filter((r) => r.platform === p && r.status === 'failed').reduce((a, b) => a + Number(b.cnt), 0);
        const circuitState = dbCb?.state === 'open' || !localCb.allowed ? 'CIRCUIT_OPEN' : successCount + failureCount === 0 ? 'UNKNOWN' : failureCount > successCount ? 'DEGRADED' : 'HEALTHY';
        return {
          platform: p,
          status: circuitState,
          verified_accounts: accMap.get(p) ?? 0,
          success_count: successCount,
          failure_count: failureCount,
          evidence_capability: PLATFORM_EVIDENCE_CAPABILITY_MATRIX[p] || 'UNVERIFIED'
        };
      })
    );
    res.json({ success: true, data: integrations });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/infrastructure/servers', requireAuth, requireRole('super_admin'), async (_req: AuthenticatedRequest, res: Response) => {
  const currentId = process.env.NODE_ID || process.env.SERVER_ID || 'codepulse';
  const peerId = currentId === 'codepulse' ? 'codepulse1' : 'codepulse';
  const m = getRuntimeMetrics();
  const gatewayUrl = process.env.GATEWAY_URL?.trim().replace(/\/+$/, '');
  const opsSecret = process.env.OPS_AUTH_SECRET?.trim();

  let coordinator: any = null;
  let capabilities: any = { provider: 'manual', supportsStart: false, supportsStop: false, automationMode: 'manual' };
  if (gatewayUrl && opsSecret) {
    try {
      const [stRes, capRes] = await Promise.all([
        fetch(`${gatewayUrl}/_ops/status`, { headers: { 'X-Ops-Secret': opsSecret }, signal: AbortSignal.timeout(2000) }),
        fetch(`${gatewayUrl}/_ops/capabilities`, { headers: { 'X-Ops-Secret': opsSecret }, signal: AbortSignal.timeout(2000) })
      ]);
      if (stRes.ok) coordinator = ((await stRes.json()) as any)?.data || null;
      if (capRes.ok) capabilities = ((await capRes.json()) as any)?.data || capabilities;
    } catch {}
  }

  res.json({
    success: true,
    data: {
      phase8RotationActive: Boolean(coordinator && process.env.ROTATION_ENABLED === 'true'),
      gatewayConnected: Boolean(coordinator),
      capabilities,
      coordinator: coordinator
        ? {
            routingEpoch: coordinator.routingEpoch,
            activeServer: coordinator.activeServer,
            rotationPaused: Boolean(coordinator.rotationPaused),
            sharedDbDegraded: Boolean(coordinator.sharedDbDegraded),
            nextRotationAt: coordinator.nextRotationAt,
            activeTransition: coordinator.activeTransition || null,
            transitionHistory: (coordinator.transitionHistory || []).slice(-20).reverse()
          }
        : null,
      servers: [
        {
          serverId: currentId,
          role: 'OBSERVED_CURRENT',
          health: 'HEALTHY',
          uptimeSeconds: m.uptimeSeconds,
          memoryMb: m.memoryMb,
          activeSyncJobs: m.sync.activeJobs,
          dbConnected: postgresAdapter.isConnected()
        },
        {
          serverId: peerId,
          role: 'STANDBY_PEER',
          health: coordinator?.servers?.[peerId === 'codepulse' ? 'A' : 'B']?.status || 'UNKNOWN',
          uptimeSeconds: null,
          memoryMb: null,
          activeSyncJobs: null,
          dbConnected: null,
          note: coordinator
            ? `Coordinator observed state: ${coordinator.servers?.[peerId === 'codepulse' ? 'A' : 'B']?.status || 'UNKNOWN'}`
            : 'Live peer control requires Phase 8 gateway coordinator authorization.'
        }
      ]
    }
  });
});

router.post('/admin/infrastructure/rotation/:action', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  const action = String(req.params.action || '');
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!['rotate', 'pause', 'resume'].includes(action) || reason.length < 5) {
    res.status(400).json({ success: false, error: 'Valid action (rotate|pause|resume) and reason (min 5 chars) required.' });
    return;
  }
  const gatewayUrl = process.env.GATEWAY_URL?.trim().replace(/\/+$/, '');
  const opsSecret = process.env.OPS_AUTH_SECRET?.trim();
  if (!gatewayUrl || !opsSecret) {
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: `ADMIN_INFRA_${action.toUpperCase()}`,
      targetType: 'infrastructure',
      targetId: 'gateway',
      reason,
      outcome: 'denied'
    });
    res.status(501).json({
      success: false,
      code: 'MANUAL_LIFECYCLE_ONLY',
      error: 'Live gateway coordinator URL / OPS_AUTH_SECRET not configured.'
    });
    return;
  }
  try {
    const pathMap: Record<string, string> = {
      rotate: '/_ops/rotate',
      pause: '/_ops/rotation/pause',
      resume: '/_ops/rotation/resume'
    };
    const gwRes = await fetch(`${gatewayUrl}${pathMap[action]}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Ops-Secret': opsSecret },
      body: JSON.stringify({ reason }),
      signal: AbortSignal.timeout(5000)
    });
    const gwBody = await gwRes.json().catch(() => ({}));
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: `ADMIN_INFRA_${action.toUpperCase()}`,
      targetType: 'infrastructure',
      targetId: 'gateway',
      reason,
      outcome: gwRes.ok ? 'success' : 'failed',
      details: { status: gwRes.status }
    });
    res.status(gwRes.status).json(gwBody);
  } catch (err: any) {
    sendSanitizedError(res, req, err, 502);
  }
});

router.get('/admin/database/metrics', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const m = getRuntimeMetrics();
    const retentionDryRun = await runBalancedRetention({ dryRun: true }).catch(() => null);
    res.json({
      success: true,
      data: {
        connected: postgresAdapter.isConnected(),
        pool: m.dbPool,
        queries: m.database,
        retentionDryRun
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/cache/metrics', requireAuth, requireRole('super_admin'), async (_req: AuthenticatedRequest, res: Response) => {
  const m = getRuntimeMetrics();
  res.json({
    success: true,
    data: {
      backend: m.cache,
      note: 'L1 browser cache metrics remain local to each client session.'
    }
  });
});

router.post('/admin/cache/invalidate', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scope = String(req.body?.scope || '').trim();
    const scopeId = String(req.body?.scopeId || '').trim();
    const reason = String(req.body?.reason || 'Scoped administrative cache invalidation').trim();
    if (!['student', 'institution', 'campus', 'leaderboard', 'public_profile'].includes(scope) || !scopeId) {
      res.status(400).json({ success: false, error: 'Valid scope and scopeId are required.' });
      return;
    }
    const version = await layeredCache.bumpScopeVersion(`${scope}:${scopeId}`);
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'INVALIDATE_CACHE_SCOPE',
      targetType: 'cache_scope',
      targetId: `${scope}:${scopeId}`,
      reason,
      details: { version }
    });
    res.json({ success: true, data: { scope: `${scope}:${scopeId}`, version } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

// ============================================================================
// SECURITY EVENTS, AUDIT LOG SEARCH/EXPORT, ANALYTICS & CONFIGURATION
// ============================================================================
router.get('/admin/security-events', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const rows = (await postgresAdapter.query(`SELECT * FROM security_events ORDER BY created_at DESC LIMIT $1`, [limit])).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/audit-logs/search', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const action = req.query.action ? String(req.query.action).trim() : null;
    const actor = req.query.actor ? String(req.query.actor).trim() : null;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const where: string[] = [];
    const params: any[] = [];
    if (action) { params.push(`%${action}%`); where.push(`action ILIKE $${params.length}`); }
    if (actor) { params.push(actor); where.push(`actor_user_id = $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit);
    const rows = (await postgresAdapter.query(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT $${params.length}`, params)).rows;
    res.json({ success: true, data: rows });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/audit-logs/export', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = (await postgresAdapter.query(`SELECT id, institution_id, actor_user_id, action, target_type, target_id, reason, outcome, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 2000`)).rows as any[];
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'EXPORT_AUDIT_LOGS',
      targetType: 'audit_logs',
      targetId: 'csv_export',
      details: { rowCount: rows.length }
    });
    const header = 'id,institution_id,actor_user_id,action,target_type,target_id,reason,outcome,created_at';
    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.id),
        escapeCsvCell(r.institution_id || ''),
        escapeCsvCell(r.actor_user_id || ''),
        escapeCsvCell(r.action),
        escapeCsvCell(r.target_type || ''),
        escapeCsvCell(r.target_id || ''),
        escapeCsvCell(r.reason || ''),
        escapeCsvCell(r.outcome || 'success'),
        escapeCsvCell(r.created_at)
      ].join(',')
    );
    res.setHeader('Content-Disposition', 'attachment; filename="codepulse-audit-logs.csv"');
    res.type('text/csv; charset=utf-8').send([header, ...lines].join('\n'));
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/analytics/summary', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [rolesRes, platRes] = await Promise.all([
      postgresAdapter.query(`SELECT role, COUNT(*)::int AS count FROM users GROUP BY role`),
      postgresAdapter.query(`SELECT platform, COUNT(*)::int AS count FROM platform_accounts WHERE connection_status = 'connected' AND is_verified = 1 GROUP BY platform`)
    ]);
    res.json({
      success: true,
      data: {
        usersByRole: rolesRes.rows,
        verifiedPlatforms: platRes.rows
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.get('/admin/configuration', requireAuth, requireRole('super_admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = (await postgresAdapter.query(`SELECT config_key, config_value, value_type, description, version, updated_at FROM platform_configurations ORDER BY config_key ASC`)).rows;
    const syncPolicy = getSyncPolicyConfig();
    res.json({
      success: true,
      data: {
        approvedReadOnlyPolicies: {
          ENABLE_AUTO_SYNC: syncPolicy.enableAutoSync,
          SYNC_COOLDOWN_HOURS: syncPolicy.cooldownHours,
          MAX_USER_SYNCS_PER_DAY: syncPolicy.maxUserSyncsPerDay,
          MAX_CONCURRENT_SYNC_JOBS: syncPolicy.maxConcurrentSyncJobs,
          MAX_PENDING_SYNC_JOBS: syncPolicy.maxPendingSyncJobs
        },
        editableConfigurations: rows
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

router.patch('/admin/configuration', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const key = String(req.body?.config_key || '').trim();
    const rawVal = req.body?.config_value;
    if (PROTECTED_POLICY_KEYS.has(key)) {
      res.status(403).json({ success: false, error: `Policy key ${key} is protected and cannot be modified here.` });
      return;
    }
    const spec = ALLOWED_EDITABLE_CONFIG_KEYS[key];
    if (!spec) {
      res.status(400).json({ success: false, error: `Configuration key "${key}" is not editable.` });
      return;
    }
    if (spec.type === 'number') {
      const n = Number(rawVal);
      if (!Number.isFinite(n) || (spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) {
        res.status(400).json({ success: false, error: `Invalid numeric value for ${key}.` });
        return;
      }
    }
    const strVal = String(rawVal ?? '').slice(0, 500);
    const saved = (
      await postgresAdapter.query(
        `INSERT INTO platform_configurations (config_key, config_value, value_type, version, updated_by, updated_at)
         VALUES ($1, $2, $3, 1, $4, NOW())
         ON CONFLICT (config_key) DO UPDATE SET
           config_value = EXCLUDED.config_value,
           version = platform_configurations.version + 1,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING config_key, config_value, value_type, version, updated_at`,
        [key, strVal, spec.type, req.userId!]
      )
    ).rows[0];
    await recordAdminAudit({
      actorUserId: req.userId!,
      action: 'UPDATE_CONFIGURATION',
      targetType: 'configuration',
      targetId: key,
      details: { value: strVal, version: saved.version }
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

export default router;
