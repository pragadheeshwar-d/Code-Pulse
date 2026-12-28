import { Router, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../auth/auth.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import {
  AuthenticatedRequest,
  getAdminReauthTtlSeconds,
  getSuperAdminMfaState,
  getUserRole,
  requireAuth,
  requireRecentReauth,
  requireRole
} from '../middleware/auth.middleware.js';
import { sendSanitizedError } from '../middleware/error.middleware.js';
import { makeEntityId } from '../services/evaluation.service.js';

const router = Router();

async function recordMfaAudit(params: {
  actorUserId: string;
  action: string;
  targetUserId?: string | null;
  outcome?: 'success' | 'denied' | 'failed';
  severity?: 'low' | 'medium' | 'high' | 'critical';
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  if (!isPostgresEnabled()) return;
  try {
    await postgresAdapter.query(
      `INSERT INTO audit_logs (id, institution_id, actor_user_id, actor_role, action, target_type, target_id, details, outcome, created_at)
       VALUES ($1, NULL, $2, 'super_admin', $3, 'user', $4, $5, $6, NOW())`,
      [
        makeEntityId('aud'),
        params.actorUserId,
        params.action,
        params.targetUserId ?? params.actorUserId,
        JSON.stringify(params.details ?? {}),
        params.outcome ?? 'success'
      ]
    );
    await postgresAdapter.query(
      `INSERT INTO security_events (id, event_type, severity, actor_user_id, target_user_id, ip_address, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      [
        makeEntityId('sec'),
        params.action,
        params.severity ?? 'medium',
        params.actorUserId,
        params.targetUserId ?? params.actorUserId,
        params.ipAddress ?? null,
        JSON.stringify(params.details ?? {})
      ]
    );
  } catch {}
}

async function markSessionMfaVerified(sessionId: string, userId: string): Promise<void> {
  if (!isPostgresEnabled() || !sessionId) return;
  await postgresAdapter.query(
    `INSERT INTO session_mfa_assurance (session_id, user_id, mfa_verified_at, reauthenticated_at, created_at, updated_at)
     SELECT s.id, s."userId", NOW(), NOW(), NOW(), NOW()
     FROM "session" s
     WHERE s.id = $1 AND s."userId" = $2
     ON CONFLICT (session_id) DO UPDATE SET
       mfa_verified_at = NOW(),
       reauthenticated_at = NOW(),
       updated_at = NOW()`,
    [sessionId, userId]
  );
}

/**
 * GET /api/admin/mfa/status
 * Allowed before MFA completion so the frontend knows whether enrollment or challenge is required.
 */
router.get('/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = await getUserRole(req.userId!);
    const isSuperAdmin = role === 'super_admin';
    if (!isSuperAdmin) {
      res.json({
        success: true,
        data: {
          isSuperAdmin: false,
          mfaRequired: false,
          mfaEnrolled: false,
          mfaVerified: true,
          reauthenticated: true,
          reauthExpiresInSeconds: 0,
          adminReauthTtlSeconds: getAdminReauthTtlSeconds()
        }
      });
      return;
    }

    const mfa = await getSuperAdminMfaState(req.userId!, req.session?.id);
    res.json({
      success: true,
      data: {
        isSuperAdmin: true,
        mfaRequired: true,
        mfaEnrolled: mfa.mfaEnrolled,
        mfaVerified: mfa.mfaVerified,
        reauthenticated: mfa.reauthenticated,
        reauthExpiresInSeconds: mfa.reauthExpiresInSeconds,
        adminReauthTtlSeconds: getAdminReauthTtlSeconds()
      }
    });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

/**
 * POST /api/admin/mfa/enroll/start
 * Starts TOTP enrollment for a Super Admin using Better Auth's twoFactor.enableTwoFactor.
 */
router.post('/enroll/start', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = await getUserRole(req.userId!);
    if (role !== 'super_admin') {
      res.status(403).json({ success: false, error: 'Super Admin role required.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ success: false, error: 'Current password is required to start MFA enrollment.' });
      return;
    }

    const result = await (auth.api as any).enableTwoFactor({
      body: { password, issuer: 'CodePulse' },
      headers: fromNodeHeaders(req.headers)
    });

    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_MFA_ENROLL_STARTED',
      severity: 'medium',
      ipAddress: req.ip
    });

    res.json({
      success: true,
      data: {
        totpURI: result?.totpURI,
        backupCodes: result?.backupCodes || []
      }
    });
  } catch (err: any) {
    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_MFA_ENROLL_STARTED',
      outcome: 'failed',
      severity: 'high',
      ipAddress: req.ip
    });
    res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.body?.message || err?.message || 'Failed to start MFA enrollment.'
    });
  }
});

/**
 * POST /api/admin/mfa/enroll/verify
 * Verifies the initial TOTP code to activate MFA and mark the current session verified.
 */
router.post('/enroll/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = await getUserRole(req.userId!);
    if (role !== 'super_admin') {
      res.status(403).json({ success: false, error: 'Super Admin role required.' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) {
      res.status(400).json({ success: false, error: 'Verification code is required.' });
      return;
    }

    const verifyResp: globalThis.Response = await (auth.api as any).verifyTOTP({
      body: { code, trustDevice: false },
      headers: fromNodeHeaders(req.headers),
      asResponse: true
    });
    if (!verifyResp.ok) {
      const errBody: any = await verifyResp.json().catch(() => ({}));
      res.status(verifyResp.status || 400).json({
        success: false,
        error: errBody?.message || 'Invalid verification code.'
      });
      return;
    }
    const setCookies = typeof (verifyResp.headers as any).getSetCookie === 'function'
      ? (verifyResp.headers as any).getSetCookie()
      : [];
    if (setCookies.length > 0) {
      res.setHeader('set-cookie', setCookies);
    }

    if (req.session?.id) {
      await markSessionMfaVerified(req.session.id, req.userId!);
    }

    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_MFA_ENROLLED',
      severity: 'medium',
      ipAddress: req.ip
    });

    res.json({ success: true, data: { mfaEnrolled: true, mfaVerified: true } });
  } catch (err: any) {
    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_MFA_ENROLL_VERIFY_FAILED',
      outcome: 'failed',
      severity: 'high',
      ipAddress: req.ip
    });
    res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.body?.message || err?.message || 'Invalid verification code.'
    });
  }
});

/**
 * POST /api/admin/mfa/verify
 * Completes MFA verification for an existing authenticated session (e.g. pre-enforcement or OAuth session).
 */
router.post('/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = await getUserRole(req.userId!);
    if (role !== 'super_admin') {
      res.status(403).json({ success: false, error: 'Super Admin role required.' });
      return;
    }
    if (!req.session?.id) {
      res.status(403).json({
        success: false,
        error: 'A valid Better Auth session is required for MFA verification.',
        code: 'SESSION_REQUIRED'
      });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const isBackupCode = Boolean(req.body?.isBackupCode);
    if (!code) {
      res.status(400).json({ success: false, error: 'Verification code is required.' });
      return;
    }

    if (isBackupCode) {
      await (auth.api as any).verifyBackupCode({
        body: { code, disableSession: false, trustDevice: false },
        headers: fromNodeHeaders(req.headers)
      });
    } else {
      await (auth.api as any).verifyTOTP({
        body: { code, trustDevice: false },
        headers: fromNodeHeaders(req.headers)
      });
    }

    await markSessionMfaVerified(req.session.id, req.userId!);

    await recordMfaAudit({
      actorUserId: req.userId!,
      action: isBackupCode ? 'ADMIN_MFA_BACKUP_USED' : 'ADMIN_MFA_VERIFIED',
      severity: isBackupCode ? 'high' : 'low',
      ipAddress: req.ip
    });

    res.json({ success: true, data: { mfaVerified: true, reauthenticated: true } });
  } catch (err: any) {
    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_MFA_VERIFY_FAILED',
      outcome: 'failed',
      severity: 'high',
      ipAddress: req.ip
    });
    res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.body?.message || err?.message || 'Invalid MFA verification code.'
    });
  }
});

/**
 * POST /api/admin/mfa/reauth
 * Sensitive-action step-up reauthentication using fresh TOTP or backup code.
 */
router.post('/reauth', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = await getUserRole(req.userId!);
    if (role !== 'super_admin') {
      res.status(403).json({ success: false, error: 'Super Admin role required.' });
      return;
    }
    const mfa = await getSuperAdminMfaState(req.userId!, req.session?.id);
    if (!mfa.mfaEnrolled || !mfa.mfaVerified || !req.session?.id) {
      res.status(403).json({
        success: false,
        error: 'Complete MFA enrollment and session verification before step-up reauthentication.',
        code: !mfa.mfaEnrolled ? 'MFA_ENROLLMENT_REQUIRED' : 'MFA_VERIFICATION_REQUIRED'
      });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const isBackupCode = Boolean(req.body?.isBackupCode);
    if (!code) {
      res.status(400).json({ success: false, error: 'Fresh authenticator code is required.' });
      return;
    }

    if (isBackupCode) {
      await (auth.api as any).verifyBackupCode({
        body: { code, disableSession: false, trustDevice: false },
        headers: fromNodeHeaders(req.headers)
      });
    } else {
      await (auth.api as any).verifyTOTP({
        body: { code, trustDevice: false },
        headers: fromNodeHeaders(req.headers)
      });
    }

    await postgresAdapter.query(
      `UPDATE session_mfa_assurance SET reauthenticated_at = NOW(), updated_at = NOW() WHERE session_id = $1 AND user_id = $2`,
      [req.session.id, req.userId!]
    );

    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_REAUTH_VERIFIED',
      severity: 'low',
      ipAddress: req.ip
    });

    res.json({
      success: true,
      data: {
        reauthenticated: true,
        reauthExpiresInSeconds: getAdminReauthTtlSeconds()
      }
    });
  } catch (err: any) {
    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_REAUTH_FAILED',
      outcome: 'failed',
      severity: 'high',
      ipAddress: req.ip
    });
    res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.body?.message || err?.message || 'Reauthentication failed.'
    });
  }
});

/**
 * POST /api/admin/mfa/backup-codes/regenerate
 */
router.post('/backup-codes/regenerate', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ success: false, error: 'Password is required to regenerate backup codes.' });
      return;
    }
    const result = await (auth.api as any).generateBackupCodes({
      body: { password },
      headers: fromNodeHeaders(req.headers)
    });

    await recordMfaAudit({
      actorUserId: req.userId!,
      action: 'ADMIN_BACKUP_CODES_REGENERATED',
      severity: 'high',
      ipAddress: req.ip
    });

    res.json({ success: true, data: { backupCodes: result?.backupCodes || [] } });
  } catch (err: any) {
    res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.body?.message || err?.message || 'Failed to regenerate backup codes.'
    });
  }
});

/**
 * POST /api/admin/mfa/reset
 * Authorized operator-controlled MFA reset for another Super Admin (never self-reset or last-admin lockout bypass).
 */
router.post('/reset', requireAuth, requireRole('super_admin'), requireRecentReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!targetUserId || reason.length < 5) {
      res.status(400).json({ success: false, error: 'targetUserId and reason (min 5 chars) are required.' });
      return;
    }
    if (targetUserId === req.userId) {
      res.status(400).json({ success: false, error: 'Self-reset via admin reset endpoint is not permitted.' });
      return;
    }

    const activeAdminCount = (
      await postgresAdapter.query<{ c: number }>(
        `SELECT COUNT(*)::int AS c FROM users WHERE role = 'super_admin' AND COALESCE(account_status, 'active') = 'active'`
      )
    ).rows[0]?.c || 0;
    if (activeAdminCount <= 1) {
      res.status(400).json({ success: false, error: 'Cannot reset MFA when only one active Super Admin exists.' });
      return;
    }

    await postgresAdapter.query(`DELETE FROM "twoFactor" WHERE "userId" = $1`, [targetUserId]);
    await postgresAdapter.query(`UPDATE "user" SET "twoFactorEnabled" = FALSE WHERE id = $1`, [targetUserId]);
    await postgresAdapter.query(`DELETE FROM session_mfa_assurance WHERE user_id = $1`, [targetUserId]);
    await postgresAdapter.query(`DELETE FROM "session" WHERE "userId" = $1`, [targetUserId]);
    await postgresAdapter.query(`DELETE FROM sessions WHERE user_id = $1`, [targetUserId]).catch(() => {});

    await recordMfaAudit({
      actorUserId: req.userId!,
      targetUserId,
      action: 'ADMIN_MFA_RESET',
      severity: 'critical',
      details: { reason },
      ipAddress: req.ip
    });

    res.json({ success: true, data: { reset: true, targetUserId } });
  } catch (err: any) {
    sendSanitizedError(res, req, err, 500);
  }
});

export default router;
