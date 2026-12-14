import { D1Database } from '@cloudflare/workers-types';
import { sha256Hex } from './enrollment';
import { sendWorkerInstitutionInviteEmail } from './email';

export interface CsvEnrollmentRow {
  row_number: number;
  email: string;
  register_number: string;
  department: string;
  year: string;
  section: string;
}

export class InstitutionalOpsService {
  constructor(private db: D1Database) {}

  async lookupUserByEmail(institutionId: string, email: string) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { exists: false };

    const user = await this.db
      .prepare('SELECT id, name, email, username, role, register_number, department, academic_year, section FROM users WHERE LOWER(email) = ?')
      .bind(cleanEmail)
      .first<any>();

    if (!user) {
      const pendingInvite = await this.db
        .prepare(`SELECT id, status, expires_at, created_at FROM institution_invites WHERE institution_id = ? AND LOWER(email) = ? AND status = 'pending' LIMIT 1`)
        .bind(institutionId, cleanEmail)
        .first<any>();
      return { exists: false, pending_invite: pendingInvite || null };
    }

    const membership = await this.db
      .prepare(
        `SELECT im.institution_id, im.role, im.status, i.name as institution_name, i.code as institution_code
         FROM institution_members im
         JOIN institutions i ON i.id = im.institution_id
         WHERE im.user_id = ? AND im.status = 'active'
         LIMIT 1`
      )
      .bind(user.id)
      .first<any>();

    return {
      exists: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        role: user.role
      },
      active_membership: membership || null,
      belongs_to_this_institution: membership?.institution_id === institutionId,
      belongs_to_other_institution: Boolean(membership && membership.institution_id !== institutionId)
    };
  }

  async addExistingStudent(
    institutionId: string,
    actorId: string,
    payload: { email: string; register_number: string; department: string; academic_year: string; section?: string; batch_id?: string }
  ) {
    const cleanEmail = payload.email.trim().toLowerCase();
    const regNo = payload.register_number.trim();
    const user = await this.db
      .prepare('SELECT id, name, email, role FROM users WHERE LOWER(email) = ?')
      .bind(cleanEmail)
      .first<any>();

    if (!user) return { error: 'User not found. Use Invite Student to send an invitation.', status: 404 };
    if (user.role === 'super_admin' || user.role === 'professor') {
      return { error: 'Cannot enroll a Professor or Super Admin account as a student.', status: 400 };
    }

    const existingMem = await this.db
      .prepare(`SELECT institution_id FROM institution_members WHERE user_id = ? AND status = 'active' LIMIT 1`)
      .bind(user.id)
      .first<{ institution_id: string }>();

    if (existingMem && existingMem.institution_id !== institutionId) {
      return { error: 'User already belongs to another active institution.', status: 409 };
    }
    if (existingMem && existingMem.institution_id === institutionId) {
      return { error: 'Student is already enrolled in this institution.', status: 409 };
    }

    const dupReg = await this.db
      .prepare(`SELECT id FROM institution_members WHERE institution_id = ? AND LOWER(register_number) = LOWER(?) AND status = 'active' LIMIT 1`)
      .bind(institutionId, regNo)
      .first();
    if (dupReg) {
      return { error: `Register number "${regNo}" is already in use in this institution.`, status: 409 };
    }

    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(`UPDATE users SET register_number = ?, department = ?, academic_year = ?, section = ?, updated_at = ? WHERE id = ?`)
        .bind(regNo, payload.department.trim(), payload.academic_year.trim(), payload.section?.trim() || null, now, user.id),
      this.db
        .prepare(
          `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
           VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(institution_id, user_id) DO UPDATE SET
             status = 'active',
             register_number = excluded.register_number,
             department = excluded.department,
             academic_year = excluded.academic_year,
             section = excluded.section,
             left_at = NULL,
             updated_at = excluded.updated_at`
        )
        .bind(`im_${crypto.randomUUID()}`, institutionId, user.id, regNo, payload.department.trim(), payload.academic_year.trim(), payload.section?.trim() || null, now, now)
    ];

    if (payload.batch_id) {
      const batch = await this.db.prepare('SELECT id FROM batches WHERE id = ? AND institution_id = ?').bind(payload.batch_id, institutionId).first();
      if (batch) {
        stmts.push(
          this.db
            .prepare(`INSERT OR IGNORE INTO batch_students (id, batch_id, institution_id, student_id, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)`)
            .bind(`bs_${crypto.randomUUID()}`, payload.batch_id, institutionId, user.id, actorId, now)
        );
      }
    }

    await this.db.batch(stmts);
    return { enrolled: true, student: { id: user.id, name: user.name, email: user.email, register_number: regNo } };
  }

  async inviteStudent(
    institutionId: string,
    actorId: string,
    payload: {
      email: string;
      register_number?: string;
      department?: string;
      academic_year?: string;
      section?: string;
      batch_id?: string;
      origin: string;
      emailConfig: { apiKey?: string; from?: string; fromName?: string };
    }
  ) {
    const cleanEmail = payload.email.trim().toLowerCase();
    const existingUser = await this.db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').bind(cleanEmail).first();
    if (existingUser) {
      return { error: 'This email already has a CodePulse account. Use Add Existing Student instead.', status: 409 };
    }

    const [inst, actor] = await Promise.all([
      this.db.prepare('SELECT id, name FROM institutions WHERE id = ?').bind(institutionId).first<{ id: string; name: string }>(),
      this.db.prepare('SELECT name FROM users WHERE id = ?').bind(actorId).first<{ name: string }>()
    ]);
    if (!inst) return { error: 'Institution not found', status: 404 };

    const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const inviteId = `inv_${crypto.randomUUID()}`;

    await this.db
      .prepare(
        `INSERT INTO institution_invites (id, institution_id, email, invite_token_hash, register_number, department, academic_year, section, batch_id, status, expires_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      )
      .bind(
        inviteId,
        institutionId,
        cleanEmail,
        tokenHash,
        payload.register_number?.trim() || null,
        payload.department?.trim() || null,
        payload.academic_year?.trim() || null,
        payload.section?.trim() || null,
        payload.batch_id || null,
        expiresAt,
        actorId,
        now
      )
      .run();

    const inviteUrl = `${payload.origin.replace(/\/$/, '')}/?invite=${encodeURIComponent(rawToken)}`;
    await sendWorkerInstitutionInviteEmail({
      apiKey: payload.emailConfig.apiKey,
      from: payload.emailConfig.from,
      fromName: payload.emailConfig.fromName,
      email: cleanEmail,
      institutionName: inst.name,
      invitedByName: actor?.name || 'Your Professor',
      url: inviteUrl
    }).catch(() => {});

    return {
      invited: true,
      invite_id: inviteId,
      email: cleanEmail,
      expires_at: expiresAt,
      invite_url: inviteUrl
    };
  }

  async listInvites(institutionId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT id, email, register_number, department, academic_year, section, status, expires_at, created_at, accepted_at
         FROM institution_invites
         WHERE institution_id = ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .bind(institutionId)
      .all<any>();
    return results || [];
  }

  // =========================================================
  // JOIN REQUEST APPROVALS
  // =========================================================
  async listJoinRequests(institutionId: string, status = 'pending') {
    const where = status === 'all' ? 'r.institution_id = ?' : 'r.institution_id = ? AND r.status = ?';
    const binds = status === 'all' ? [institutionId] : [institutionId, status];
    const { results } = await this.db
      .prepare(
        `SELECT r.*, u.name as student_name, u.email as student_email, u.username as student_username,
                rev.name as reviewer_name
         FROM institution_join_requests r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN users rev ON rev.id = r.reviewed_by
         WHERE ${where}
         ORDER BY r.created_at DESC
         LIMIT 100`
      )
      .bind(...binds)
      .all<any>();
    return results || [];
  }

  async reviewJoinRequest(
    institutionId: string,
    requestId: string,
    reviewerId: string,
    decision: 'approved' | 'rejected',
    reason?: string
  ) {
    const req = await this.db
      .prepare(`SELECT * FROM institution_join_requests WHERE id = ? AND institution_id = ? AND status = 'pending'`)
      .bind(requestId, institutionId)
      .first<any>();
    if (!req) return { error: 'Pending join request not found in your institution', status: 404 };

    const now = new Date().toISOString();
    if (decision === 'rejected') {
      await this.db
        .prepare(
          `UPDATE institution_join_requests
           SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(reason?.trim() || null, reviewerId, now, now, requestId)
        .run();
      return { status: 'rejected', request_id: requestId };
    }

    // Check duplicate active membership or duplicate register number before approving
    const [existingMem, dupReg] = await Promise.all([
      this.db.prepare(`SELECT institution_id FROM institution_members WHERE user_id = ? AND status = 'active' LIMIT 1`).bind(req.user_id).first<any>(),
      req.register_number
        ? this.db
            .prepare(`SELECT id FROM institution_members WHERE institution_id = ? AND LOWER(register_number) = LOWER(?) AND status = 'active' LIMIT 1`)
            .bind(institutionId, req.register_number)
            .first()
        : Promise.resolve(null)
    ]);

    if (existingMem && existingMem.institution_id !== institutionId) {
      return { error: 'Student has already joined another institution.', status: 409 };
    }
    if (dupReg) {
      return { error: `Register number "${req.register_number}" is already assigned to another student in this institution.`, status: 409 };
    }

    await this.db.batch([
      this.db
        .prepare(`UPDATE users SET register_number = ?, department = ?, academic_year = ?, section = ?, updated_at = ? WHERE id = ?`)
        .bind(req.register_number, req.department, req.academic_year, req.section, now, req.user_id),
      this.db
        .prepare(
          `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
           VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(institution_id, user_id) DO UPDATE SET
             status = 'active',
             register_number = excluded.register_number,
             department = excluded.department,
             academic_year = excluded.academic_year,
             section = excluded.section,
             left_at = NULL,
             updated_at = excluded.updated_at`
        )
        .bind(`im_${crypto.randomUUID()}`, institutionId, req.user_id, req.register_number, req.department, req.academic_year, req.section, now, now),
      this.db
        .prepare(`UPDATE institution_join_requests SET status = 'approved', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`)
        .bind(reviewerId, now, now, requestId)
    ]);

    return { status: 'approved', request_id: requestId, student_id: req.user_id };
  }

  // =========================================================
  // STUDENT TRANSFER (within institution or across institutions by Super Admin)
  // =========================================================
  async transferStudent(
    actorId: string,
    actorRole: string,
    currentInstitutionId: string,
    studentId: string,
    payload: {
      to_institution_id?: string;
      department?: string;
      academic_year?: string;
      section?: string;
      to_batch_id?: string;
      reason?: string;
    }
  ) {
    const member = await this.db
      .prepare(`SELECT * FROM institution_members WHERE institution_id = ? AND user_id = ? AND role = 'student' AND status = 'active'`)
      .bind(currentInstitutionId, studentId)
      .first<any>();
    if (!member) return { error: 'Active student not found in source institution.', status: 404 };

    const targetInstId = payload.to_institution_id && actorRole === 'super_admin' ? payload.to_institution_id : currentInstitutionId;
    if (payload.to_institution_id && payload.to_institution_id !== currentInstitutionId && actorRole !== 'super_admin') {
      return { error: 'Only Super Admin can transfer students to a different institution.', status: 403 };
    }

    const now = new Date().toISOString();
    const newDept = payload.department?.trim() || member.department;
    const newYear = payload.academic_year?.trim() || member.academic_year;
    const newSection = payload.section !== undefined ? (payload.section?.trim() || null) : member.section;

    const currentBatch = await this.db
      .prepare(`SELECT batch_id FROM batch_students WHERE student_id = ? AND institution_id = ? LIMIT 1`)
      .bind(studentId, currentInstitutionId)
      .first<{ batch_id: string }>();

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(`UPDATE users SET department = ?, academic_year = ?, section = ?, updated_at = ? WHERE id = ?`)
        .bind(newDept, newYear, newSection, now, studentId)
    ];

    if (targetInstId === currentInstitutionId) {
      stmts.push(
        this.db
          .prepare(`UPDATE institution_members SET department = ?, academic_year = ?, section = ?, updated_at = ? WHERE id = ?`)
          .bind(newDept, newYear, newSection, now, member.id)
      );
    } else {
      // Cross-institution transfer (Super Admin only): mark old membership transferred, create new membership, preserve assignments & personal stats
      stmts.push(
        this.db
          .prepare(`UPDATE institution_members SET status = 'transferred', left_at = ?, updated_at = ? WHERE id = ?`)
          .bind(now, now, member.id),
        this.db
          .prepare(
            `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
             VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
             ON CONFLICT(institution_id, user_id) DO UPDATE SET
               status = 'active',
               department = excluded.department,
               academic_year = excluded.academic_year,
               section = excluded.section,
               left_at = NULL,
               updated_at = excluded.updated_at`
          )
          .bind(`im_${crypto.randomUUID()}`, targetInstId, studentId, member.register_number, newDept, newYear, newSection, now, now)
      );
    }

    if (payload.to_batch_id) {
      const targetBatch = await this.db.prepare('SELECT id FROM batches WHERE id = ? AND institution_id = ?').bind(payload.to_batch_id, targetInstId).first();
      if (!targetBatch) return { error: 'Target batch not found in destination institution.', status: 404 };
      stmts.push(
        this.db.prepare(`DELETE FROM batch_students WHERE student_id = ? AND institution_id = ?`).bind(studentId, currentInstitutionId),
        this.db
          .prepare(`INSERT OR IGNORE INTO batch_students (id, batch_id, institution_id, student_id, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(`bs_${crypto.randomUUID()}`, payload.to_batch_id, targetInstId, studentId, actorId, now)
      );
    }

    stmts.push(
      this.db
        .prepare(
          `INSERT INTO student_transfer_history (id, user_id, from_institution_id, to_institution_id, from_department, to_department, from_year, to_year, from_section, to_section, from_batch_id, to_batch_id, initiated_by, approved_by, reason, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `tr_${crypto.randomUUID()}`,
          studentId,
          currentInstitutionId,
          targetInstId,
          member.department,
          newDept,
          member.academic_year,
          newYear,
          member.section,
          newSection,
          currentBatch?.batch_id || null,
          payload.to_batch_id || null,
          actorId,
          actorId,
          payload.reason?.trim() || null,
          now
        )
    );

    await this.db.batch(stmts);
    return { transferred: true, to_institution_id: targetInstId };
  }

  // =========================================================
  // BULK CSV STUDENT ENROLLMENT
  // =========================================================
  async validateCsvRows(institutionId: string, rows: CsvEnrollmentRow[]) {
    const emails = Array.from(new Set(rows.map(r => r.email.trim().toLowerCase()).filter(Boolean)));
    const regNos = Array.from(new Set(rows.map(r => r.register_number.trim().toLowerCase()).filter(Boolean)));

    const userByEmail = new Map<string, any>();
    if (emails.length > 0) {
      for (let i = 0; i < emails.length; i += 80) {
        const chunk = emails.slice(i, i + 80);
        const ph = chunk.map(() => '?').join(',');
        const { results } = await this.db
          .prepare(`SELECT id, name, email, role FROM users WHERE LOWER(email) IN (${ph})`)
          .bind(...chunk)
          .all<any>();
        for (const u of results || []) userByEmail.set(u.email.toLowerCase(), u);
      }
    }

    const activeMembershipByUser = new Map<string, string>();
    const userIds = Array.from(userByEmail.values()).map(u => u.id);
    if (userIds.length > 0) {
      for (let i = 0; i < userIds.length; i += 80) {
        const chunk = userIds.slice(i, i + 80);
        const ph = chunk.map(() => '?').join(',');
        const { results } = await this.db
          .prepare(`SELECT user_id, institution_id FROM institution_members WHERE status = 'active' AND user_id IN (${ph})`)
          .bind(...chunk)
          .all<any>();
        for (const m of results || []) activeMembershipByUser.set(m.user_id, m.institution_id);
      }
    }

    const existingRegNos = new Set<string>();
    if (regNos.length > 0) {
      for (let i = 0; i < regNos.length; i += 80) {
        const chunk = regNos.slice(i, i + 80);
        const ph = chunk.map(() => '?').join(',');
        const { results } = await this.db
          .prepare(`SELECT LOWER(register_number) as reg FROM institution_members WHERE institution_id = ? AND status = 'active' AND LOWER(register_number) IN (${ph})`)
          .bind(institutionId, ...chunk)
          .all<any>();
        for (const r of results || []) existingRegNos.add(r.reg);
      }
    }

    const seenEmails = new Set<string>();
    const seenRegs = new Set<string>();

    const evaluated = rows.map(row => {
      const email = (row.email || '').trim().toLowerCase();
      const reg = (row.register_number || '').trim();
      const dept = (row.department || '').trim();
      const year = (row.year || '').trim();
      const section = (row.section || '').trim();
      const batchName = [dept, year, section].filter(Boolean).join(' – ');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ...row, batch_name: batchName, status: 'invalid', reason: 'Invalid or missing email' };
      }
      if (!reg) {
        return { ...row, batch_name: batchName, status: 'invalid', reason: 'Missing register_number' };
      }
      if (!dept || !year) {
        return { ...row, batch_name: batchName, status: 'invalid', reason: 'Missing department or year' };
      }
      if (seenEmails.has(email)) {
        return { ...row, batch_name: batchName, status: 'duplicate_email', reason: 'Duplicate email in CSV' };
      }
      seenEmails.add(email);

      if (seenRegs.has(reg.toLowerCase()) || existingRegNos.has(reg.toLowerCase())) {
        return { ...row, batch_name: batchName, status: 'duplicate_register_number', reason: 'Duplicate register number' };
      }
      seenRegs.add(reg.toLowerCase());

      const user = userByEmail.get(email);
      if (!user) {
        return { ...row, batch_name: batchName, status: 'unregistered', reason: 'No CodePulse account registered for this email' };
      }
      if (user.role === 'super_admin' || user.role === 'professor') {
        return { ...row, batch_name: batchName, status: 'invalid', reason: `Account has role "${user.role}"` };
      }

      const activeInst = activeMembershipByUser.get(user.id);
      if (activeInst === institutionId) {
        return { ...row, user_id: user.id, batch_name: batchName, status: 'already_enrolled', reason: 'Already enrolled in this institution' };
      }
      if (activeInst && activeInst !== institutionId) {
        return { ...row, batch_name: batchName, status: 'other_institution', reason: 'Enrolled in another institution' };
      }

      return { ...row, user_id: user.id, user_name: user.name, batch_name: batchName, status: 'ready', reason: 'Ready to enroll' };
    });

    const summary = {
      total_rows: evaluated.length,
      ready_count: evaluated.filter(r => r.status === 'ready').length,
      already_enrolled_count: evaluated.filter(r => r.status === 'already_enrolled').length,
      unregistered_count: evaluated.filter(r => r.status === 'unregistered').length,
      duplicate_count: evaluated.filter(r => r.status === 'duplicate_email' || r.status === 'duplicate_register_number').length,
      invalid_count: evaluated.filter(r => r.status === 'invalid' || r.status === 'other_institution').length
    };

    return { summary, rows: evaluated };
  }

  async confirmCsvEnrollment(institutionId: string, actorId: string, filename: string, rows: CsvEnrollmentRow[]) {
    const { evaluated, summary } = await (async () => {
      const v = await this.validateCsvRows(institutionId, rows);
      return { evaluated: v.rows, summary: v.summary };
    })();

    const readyRows = evaluated.filter(r => r.status === 'ready');
    const errorRows = evaluated.filter(r => r.status !== 'ready');
    const now = new Date().toISOString();

    // Match or create batches for ready rows
    const batchIdByName = new Map<string, string>();
    const { results: existingBatches } = await this.db
      .prepare('SELECT id, name FROM batches WHERE institution_id = ?')
      .bind(institutionId)
      .all<{ id: string; name: string }>();
    for (const b of existingBatches || []) {
      batchIdByName.set(b.name.toLowerCase(), b.id);
    }

    let successCount = 0;
    const runtimeErrors: any[] = [...errorRows];

    for (const r of readyRows) {
      try {
        const bName = r.batch_name || `${r.department} – ${r.year}`;
        let batchId = batchIdByName.get(bName.toLowerCase());
        if (!batchId) {
          batchId = `batch_${crypto.randomUUID()}`;
          await this.db
            .prepare(
              `INSERT OR IGNORE INTO batches (id, institution_id, name, department, academic_year, section, status, created_by, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
            )
            .bind(batchId, institutionId, bName, r.department.trim(), r.year.trim(), r.section?.trim() || null, actorId, now, now)
            .run();
          const created = await this.db.prepare('SELECT id FROM batches WHERE institution_id = ? AND LOWER(name) = LOWER(?)').bind(institutionId, bName).first<{ id: string }>();
          batchId = created?.id || batchId;
          batchIdByName.set(bName.toLowerCase(), batchId);
        }

        await this.db.batch([
          this.db
            .prepare(`UPDATE users SET register_number = ?, department = ?, academic_year = ?, section = ?, updated_at = ? WHERE id = ?`)
            .bind(r.register_number.trim(), r.department.trim(), r.year.trim(), r.section?.trim() || null, now, (r as any).user_id),
          this.db
            .prepare(
              `INSERT INTO institution_members (id, institution_id, user_id, role, status, register_number, department, academic_year, section, joined_at, updated_at)
               VALUES (?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?)
               ON CONFLICT(institution_id, user_id) DO UPDATE SET
                 status = 'active',
                 register_number = excluded.register_number,
                 department = excluded.department,
                 academic_year = excluded.academic_year,
                 section = excluded.section,
                 left_at = NULL,
                 updated_at = excluded.updated_at`
            )
            .bind(`im_${crypto.randomUUID()}`, institutionId, (r as any).user_id, r.register_number.trim(), r.department.trim(), r.year.trim(), r.section?.trim() || null, now, now),
          this.db
            .prepare(`INSERT OR IGNORE INTO batch_students (id, batch_id, institution_id, student_id, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)`)
            .bind(`bs_${crypto.randomUUID()}`, batchId, institutionId, (r as any).user_id, actorId, now)
        ]);
        successCount++;
      } catch (err: any) {
        runtimeErrors.push({ ...r, status: 'failed', reason: err?.message || 'Database insert error' });
      }
    }

    const jobId = `imp_${crypto.randomUUID()}`;
    await this.db
      .prepare(
        `INSERT INTO student_import_jobs (id, institution_id, uploaded_by, filename, total_rows, success_count, already_enrolled_count, unregistered_count, failure_count, errors_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`
      )
      .bind(
        jobId,
        institutionId,
        actorId,
        filename || 'students.csv',
        summary.total_rows,
        successCount,
        summary.already_enrolled_count,
        summary.unregistered_count,
        runtimeErrors.length,
        JSON.stringify(runtimeErrors),
        now
      )
      .run();

    const escapeCsv = (val: any) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const errorCsv = [
      ['row_number', 'email', 'register_number', 'department', 'year', 'section', 'status', 'reason'].join(','),
      ...runtimeErrors.map(e =>
        [e.row_number, e.email, e.register_number, e.department, e.year, e.section, e.status, e.reason].map(escapeCsv).join(',')
      )
    ].join('\n');

    return {
      job_id: jobId,
      total_rows: summary.total_rows,
      success_count: successCount,
      already_enrolled_count: summary.already_enrolled_count,
      unregistered_count: summary.unregistered_count,
      failure_count: runtimeErrors.length,
      errors: runtimeErrors,
      error_csv: errorCsv
    };
  }

  async listImportJobs(institutionId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT j.id, j.filename, j.total_rows, j.success_count, j.already_enrolled_count, j.unregistered_count, j.failure_count, j.status, j.created_at, u.name as uploaded_by_name
         FROM student_import_jobs j
         LEFT JOIN users u ON u.id = j.uploaded_by
         WHERE j.institution_id = ?
         ORDER BY j.created_at DESC
         LIMIT 20`
      )
      .bind(institutionId)
      .all<any>();
    return results || [];
  }
}
