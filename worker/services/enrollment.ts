import { D1Database } from '@cloudflare/workers-types';

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateCodeSuffix(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => chars[b % chars.length]).join('');
}

export class EnrollmentService {
  constructor(private db: D1Database) {}

  private async checkAndRecordRateLimit(userId: string): Promise<{ allowed: boolean; retryAfterMinutes?: number }> {
    const now = Date.now();
    const row = await this.db
      .prepare('SELECT * FROM join_code_rate_limits WHERE user_id = ?')
      .bind(userId)
      .first<any>();

    if (row?.locked_until) {
      const lockedUntilMs = Date.parse(row.locked_until);
      if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > now) {
        return { allowed: false, retryAfterMinutes: Math.ceil((lockedUntilMs - now) / 60000) };
      }
    }

    const windowMs = 15 * 60 * 1000;
    const windowStartMs = row?.window_start ? Date.parse(row.window_start) : 0;
    const inWindow = !Number.isNaN(windowStartMs) && now - windowStartMs < windowMs;
    const nextAttempts = inWindow ? (row?.attempts || 0) + 1 : 1;
    const nextWindowStart = inWindow ? row.window_start : new Date(now).toISOString();
    const lockedUntil = nextAttempts >= 6 ? new Date(now + windowMs).toISOString() : null;

    await this.db
      .prepare(
        `INSERT INTO join_code_rate_limits (user_id, attempts, window_start, locked_until)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           attempts = excluded.attempts,
           window_start = excluded.window_start,
           locked_until = excluded.locked_until`
      )
      .bind(userId, nextAttempts, nextWindowStart, lockedUntil)
      .run();

    if (lockedUntil) {
      return { allowed: false, retryAfterMinutes: 15 };
    }
    return { allowed: true };
  }

  private async clearRateLimit(userId: string): Promise<void> {
    await this.db.prepare('DELETE FROM join_code_rate_limits WHERE user_id = ?').bind(userId).run().catch(() => {});
  }

  async generateJoinCode(institutionId: string, expiresInDays?: number) {
    const inst = await this.db
      .prepare('SELECT id, code, name FROM institutions WHERE id = ? AND status = \'active\'')
      .bind(institutionId)
      .first<{ id: string; code: string; name: string }>();
    if (!inst) return null;

    const cleanPrefix = inst.code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'INST';
    const rawCode = `${cleanPrefix}-${generateCodeSuffix(6)}`;
    const hash = await sha256Hex(rawCode);
    const hint = `${cleanPrefix}-****${rawCode.slice(-2)}`;
    const expiresAt = expiresInDays && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 86400000).toISOString()
      : null;

    await this.db
      .prepare(
        `UPDATE institutions
         SET join_code_hash = ?, join_code_hint = ?, join_code_expires_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(hash, hint, expiresAt, new Date().toISOString(), institutionId)
      .run();

    return {
      institution_id: institutionId,
      join_code: rawCode,
      join_code_hint: hint,
      expires_at: expiresAt
    };
  }

  async validateJoinCode(userId: string, rawCode: string) {
    const rl = await this.checkAndRecordRateLimit(userId);
    if (!rl.allowed) {
      return { error: `Too many join code attempts. Try again in ${rl.retryAfterMinutes} minutes.`, status: 429 };
    }

    const normalized = String(rawCode || '').trim().toUpperCase();
    if (!normalized || normalized.length < 4) {
      return { error: 'Please enter a valid institution join code.', status: 400 };
    }

    const hash = await sha256Hex(normalized);
    const inst = await this.db
      .prepare(
        `SELECT id, name, code, enrollment_mode, enrollment_enabled, join_code_expires_at
         FROM institutions
         WHERE join_code_hash = ? AND status = 'active'
         LIMIT 1`
      )
      .bind(hash)
      .first<any>();

    if (!inst) {
      return { error: 'Invalid institution join code.', status: 404 };
    }
    if (!inst.enrollment_enabled || inst.enrollment_mode === 'invite_only') {
      return { error: 'This institution is not currently accepting join code enrollments.', status: 403 };
    }
    if (inst.join_code_expires_at && Date.parse(inst.join_code_expires_at) < Date.now()) {
      return { error: 'This institution join code has expired. Ask your administrator for a new code.', status: 410 };
    }

    await this.clearRateLimit(userId);
    return {
      valid: true,
      institution: {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        enrollment_mode: inst.enrollment_mode
      }
    };
  }

  async findVerifiedEmailInstitutionMatch(userId: string) {
    const authUser = await this.db
      .prepare('SELECT email, "emailVerified" FROM "user" WHERE id = ?')
      .bind(userId)
      .first<{ email: string; emailVerified: number }>();

    if (!authUser || !authUser.emailVerified || !authUser.email || !authUser.email.includes('@')) {
      return null;
    }

    const domain = authUser.email.split('@')[1].toLowerCase().trim();
    const { results: insts } = await this.db
      .prepare(
        `SELECT id, name, code, verified_email_domains, enrollment_mode, enrollment_enabled
         FROM institutions
         WHERE status = 'active' AND enrollment_enabled = 1 AND verified_email_domains IS NOT NULL AND verified_email_domains != ''`
      )
      .all<any>();

    for (const inst of insts || []) {
      let domains: string[] = [];
      try {
        const parsed = JSON.parse(inst.verified_email_domains);
        if (Array.isArray(parsed)) domains = parsed.map((d: any) => String(d).toLowerCase().replace(/^@+/, '').trim());
      } catch {
        domains = String(inst.verified_email_domains)
          .split(',')
          .map(d => d.toLowerCase().replace(/^@+/, '').trim())
          .filter(Boolean);
      }
      if (domains.includes(domain)) {
        return {
          institution: {
            id: inst.id,
            name: inst.name,
            code: inst.code,
            enrollment_mode: inst.enrollment_mode
          },
          matched_domain: domain
        };
      }
    }
    return null;
  }

  async getMyMembershipStatus(userId: string) {
    const [activeMembership, requests, domainMatch] = await Promise.all([
      this.db
        .prepare(
          `SELECT im.*, i.name as institution_name, i.code as institution_code, i.city, i.country
           FROM institution_members im
           JOIN institutions i ON i.id = im.institution_id
           WHERE im.user_id = ? AND im.status = 'active'
           LIMIT 1`
        )
        .bind(userId)
        .first<any>(),
      this.db
        .prepare(
          `SELECT r.*, i.name as institution_name, i.code as institution_code
           FROM institution_join_requests r
           JOIN institutions i ON i.id = r.institution_id
           WHERE r.user_id = ?
           ORDER BY r.created_at DESC
           LIMIT 10`
        )
        .bind(userId)
        .all<any>(),
      this.findVerifiedEmailInstitutionMatch(userId)
    ]);

    return {
      active_membership: activeMembership || null,
      join_requests: requests.results || [],
      verified_email_match: domainMatch
    };
  }

  async requestEnrollment(
    userId: string,
    payload: {
      join_method: 'join_code' | 'verified_email';
      join_code?: string;
      institution_id?: string;
      register_number: string;
      department: string;
      academic_year: string;
      section?: string;
    }
  ) {
    // 1. Prevent duplicate active institution membership
    const existingMember = await this.db
      .prepare(`SELECT id, institution_id FROM institution_members WHERE user_id = ? AND status = 'active' LIMIT 1`)
      .bind(userId)
      .first<any>();
    if (existingMember) {
      return { error: 'You already belong to an active institution. Leave your current institution first.', status: 409 };
    }

    let targetInst: any = null;
    if (payload.join_method === 'join_code') {
      const check = await this.validateJoinCode(userId, payload.join_code || '');
      if ('error' in check) return check;
      targetInst = check.institution;
    } else {
      const match = await this.findVerifiedEmailInstitutionMatch(userId);
      if (!match || (payload.institution_id && match.institution.id !== payload.institution_id)) {
        return { error: 'Your verified email domain does not match an eligible institution.', status: 403 };
      }
      targetInst = match.institution;
    }

    const regNo = payload.register_number.trim();
    // 2. Enforce unique register number within the institution
    const dupReg = await this.db
      .prepare(
        `SELECT id FROM institution_members
         WHERE institution_id = ? AND LOWER(register_number) = LOWER(?) AND status = 'active'
         LIMIT 1`
      )
      .bind(targetInst.id, regNo)
      .first();
    if (dupReg) {
      return { error: `Register number "${regNo}" is already registered in ${targetInst.name}.`, status: 409 };
    }

    const now = new Date().toISOString();
    const autoApprove = targetInst.enrollment_mode === 'auto' || payload.join_method === 'verified_email';

    if (autoApprove) {
      await this.db.batch([
        this.db
          .prepare(
            `UPDATE users
             SET register_number = ?, department = ?, academic_year = ?, section = ?, updated_at = ?
             WHERE id = ?`
          )
          .bind(regNo, payload.department.trim(), payload.academic_year.trim(), payload.section?.trim() || null, now, userId),
        this.db
          .prepare(
            `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
             VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
             ON CONFLICT(institution_id, user_id) DO UPDATE SET
               role = 'student',
               status = 'active',
               register_number = excluded.register_number,
               department = excluded.department,
               academic_year = excluded.academic_year,
               section = excluded.section,
               left_at = NULL,
               updated_at = excluded.updated_at`
          )
          .bind(`im_${crypto.randomUUID()}`, targetInst.id, userId, regNo, payload.department.trim(), payload.academic_year.trim(), payload.section?.trim() || null, now, now)
      ]);

      return {
        enrolled: true,
        status: 'approved',
        institution: targetInst
      };
    }

    // Approval required -> create join request (prevent duplicate pending)
    const pendingReq = await this.db
      .prepare(`SELECT id FROM institution_join_requests WHERE institution_id = ? AND user_id = ? AND status = 'pending' LIMIT 1`)
      .bind(targetInst.id, userId)
      .first();
    if (pendingReq) {
      return { error: 'You already have a pending enrollment request for this institution.', status: 409 };
    }

    const reqId = `jr_${crypto.randomUUID()}`;
    await this.db
      .prepare(
        `INSERT INTO institution_join_requests (id, institution_id, user_id, join_method, register_number, department, academic_year, section, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
      .bind(
        reqId,
        targetInst.id,
        userId,
        payload.join_method,
        regNo,
        payload.department.trim(),
        payload.academic_year.trim(),
        payload.section?.trim() || null,
        now,
        now
      )
      .run();

    return {
      enrolled: false,
      status: 'pending',
      request_id: reqId,
      institution: targetInst
    };
  }

  async cancelJoinRequest(userId: string, requestId: string) {
    const existing = await this.db
      .prepare(`SELECT id FROM institution_join_requests WHERE id = ? AND user_id = ? AND status = 'pending'`)
      .bind(requestId, userId)
      .first();
    if (!existing) return false;
    await this.db
      .prepare(`UPDATE institution_join_requests SET status = 'cancelled', updated_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), requestId)
      .run();
    return true;
  }

  async leaveInstitution(userId: string) {
    const member = await this.db
      .prepare(`SELECT id, institution_id, role FROM institution_members WHERE user_id = ? AND status = 'active' LIMIT 1`)
      .bind(userId)
      .first<any>();
    if (!member) return { error: 'You are not currently enrolled in an active institution.', status: 404 };
    if (member.role === 'professor') {
      return { error: 'Professors must have their role revoked by a Super Admin before leaving.', status: 403 };
    }

    const now = new Date().toISOString();
    // Preserve personal coding statistics, user_problems, and public profile; only mark membership as 'left'
    await this.db
      .prepare(`UPDATE institution_members SET status = 'left', left_at = ?, updated_at = ? WHERE id = ?`)
      .bind(now, now, member.id)
      .run();

    return { left: true, institution_id: member.institution_id };
  }

  async acceptInvite(userId: string, rawToken: string) {
    const hash = await sha256Hex(rawToken.trim());
    const invite = await this.db
      .prepare(
        `SELECT inv.*, i.name as institution_name, i.code as institution_code
         FROM institution_invites inv
         JOIN institutions i ON i.id = inv.institution_id
         WHERE inv.invite_token_hash = ? AND inv.status = 'pending'
         LIMIT 1`
      )
      .bind(hash)
      .first<any>();

    if (!invite) return { error: 'Invitation not found or already used.', status: 404 };
    if (Date.parse(invite.expires_at) < Date.now()) {
      await this.db.prepare(`UPDATE institution_invites SET status = 'expired' WHERE id = ?`).bind(invite.id).run();
      return { error: 'This invitation has expired.', status: 410 };
    }

    const authUser = await this.db
      .prepare('SELECT email, "emailVerified" FROM "user" WHERE id = ?')
      .bind(userId)
      .first<{ email: string; emailVerified: number }>();

    if (!authUser || authUser.email.toLowerCase().trim() !== invite.email.toLowerCase().trim()) {
      return { error: `Please sign in with the invited email (${invite.email}) to accept this invitation.`, status: 403 };
    }

    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE users
           SET register_number = COALESCE(?, register_number),
               department = COALESCE(?, department),
               academic_year = COALESCE(?, academic_year),
               section = COALESCE(?, section),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(invite.register_number, invite.department, invite.academic_year, invite.section, now, userId),
      this.db
        .prepare(
          `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
           VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(institution_id, user_id) DO UPDATE SET
             status = 'active',
             register_number = COALESCE(excluded.register_number, institution_members.register_number),
             department = COALESCE(excluded.department, institution_members.department),
             academic_year = COALESCE(excluded.academic_year, institution_members.academic_year),
             section = COALESCE(excluded.section, institution_members.section),
             left_at = NULL,
             updated_at = excluded.updated_at`
        )
        .bind(`im_${crypto.randomUUID()}`, invite.institution_id, userId, invite.register_number, invite.department, invite.academic_year, invite.section, now, now),
      this.db
        .prepare(`UPDATE institution_invites SET status = 'accepted', accepted_by = ?, accepted_at = ? WHERE id = ?`)
        .bind(userId, now, invite.id)
    ];

    if (invite.batch_id) {
      stmts.push(
        this.db
          .prepare(
            `INSERT OR IGNORE INTO batch_students (id, batch_id, institution_id, student_id, added_by, added_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(`bs_${crypto.randomUUID()}`, invite.batch_id, invite.institution_id, userId, invite.created_by, now)
      );
    }

    await this.db.batch(stmts);
    return {
      accepted: true,
      institution: { id: invite.institution_id, name: invite.institution_name, code: invite.institution_code }
    };
  }
}
