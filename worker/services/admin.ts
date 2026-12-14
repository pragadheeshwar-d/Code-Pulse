import { D1Database } from '@cloudflare/workers-types';

export class AdminService {
  constructor(private db: D1Database) {}

  async listInstitutions() {
    const { results } = await this.db.prepare(
      `WITH latest_snap AS (
         SELECT s.user_id, s.platform, s.total_solved,
                ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
         FROM stat_snapshots s
         JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
       ),
       user_solved AS (
         SELECT user_id, SUM(total_solved) as total_solved FROM latest_snap WHERE rn = 1 GROUP BY user_id
       )
       SELECT i.*,
              COUNT(DISTINCT CASE WHEN im.role = 'student' AND im.status = 'active' THEN im.user_id END) as student_count,
              COUNT(DISTINCT CASE WHEN im.role = 'professor' AND im.status = 'active' THEN im.user_id END) as professor_count,
              (SELECT COUNT(*) FROM batches b WHERE b.institution_id = i.id AND b.status = 'active') as batch_count,
              COALESCE(SUM(CASE WHEN im.role = 'student' AND im.status = 'active' THEN COALESCE(us.total_solved, 0) ELSE 0 END), 0) as total_problems_solved
       FROM institutions i
       LEFT JOIN institution_members im ON im.institution_id = i.id
       LEFT JOIN user_solved us ON us.user_id = im.user_id
       GROUP BY i.id
       ORDER BY i.created_at DESC`
    ).all<any>();

    return results || [];
  }

  async createInstitution(
    createdBy: string,
    payload: { name: string; code: string; domain?: string; city?: string; state?: string; country?: string }
  ) {
    const id = `inst_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    await this.db.prepare(
      `INSERT INTO institutions (id, name, code, domain, city, state, country, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).bind(
      id,
      payload.name.trim(),
      payload.code.trim().toUpperCase(),
      payload.domain?.trim() || null,
      payload.city?.trim() || null,
      payload.state?.trim() || null,
      payload.country?.trim() || null,
      createdBy,
      now,
      now
    ).run();

    return this.db.prepare(`SELECT * FROM institutions WHERE id = ?`).bind(id).first<any>();
  }

  async updateInstitution(
    institutionId: string,
    payload: {
      name?: string;
      code?: string;
      domain?: string;
      city?: string;
      state?: string;
      country?: string;
      status?: 'active' | 'archived';
      verified_email_domains?: string[] | string;
      enrollment_mode?: 'auto' | 'approval_required' | 'invite_only';
      enrollment_enabled?: boolean;
    }
  ) {
    const existing = await this.db.prepare(`SELECT * FROM institutions WHERE id = ?`).bind(institutionId).first<any>();
    if (!existing) return null;

    let domainsJson: string | null = null;
    if (payload.verified_email_domains !== undefined) {
      const list = Array.isArray(payload.verified_email_domains)
        ? payload.verified_email_domains
        : String(payload.verified_email_domains).split(',');
      const cleaned = Array.from(
        new Set(list.map(d => d.trim().toLowerCase().replace(/^@+/, '')).filter(Boolean))
      );
      domainsJson = JSON.stringify(cleaned);
    }

    const now = new Date().toISOString();
    await this.db.prepare(
      `UPDATE institutions
       SET name = COALESCE(?, name),
           code = COALESCE(?, code),
           domain = COALESCE(?, domain),
           city = COALESCE(?, city),
           state = COALESCE(?, state),
           country = COALESCE(?, country),
           status = COALESCE(?, status),
           verified_email_domains = COALESCE(?, verified_email_domains),
           enrollment_mode = COALESCE(?, enrollment_mode),
           enrollment_enabled = COALESCE(?, enrollment_enabled),
           updated_at = ?
       WHERE id = ?`
    ).bind(
      payload.name?.trim() || null,
      payload.code?.trim().toUpperCase() || null,
      payload.domain !== undefined ? (payload.domain?.trim() || null) : null,
      payload.city !== undefined ? (payload.city?.trim() || null) : null,
      payload.state !== undefined ? (payload.state?.trim() || null) : null,
      payload.country !== undefined ? (payload.country?.trim() || null) : null,
      payload.status || null,
      domainsJson,
      payload.enrollment_mode || null,
      typeof payload.enrollment_enabled === 'boolean' ? (payload.enrollment_enabled ? 1 : 0) : null,
      now,
      institutionId
    ).run();

    const updated = await this.db.prepare(`SELECT id, name, code, domain, city, state, country, status, join_code_hint, join_code_expires_at, verified_email_domains, enrollment_mode, enrollment_enabled, created_at, updated_at FROM institutions WHERE id = ?`).bind(institutionId).first<any>();
    return updated;
  }

  async getInstitutionDetail(institutionId: string) {
    const inst = await this.db.prepare(`SELECT id, name, code, domain, city, state, country, status, join_code_hint, join_code_expires_at, verified_email_domains, enrollment_mode, enrollment_enabled, created_at, updated_at FROM institutions WHERE id = ?`).bind(institutionId).first<any>();
    if (!inst) return null;

    const [{ results: professors }, { results: students }, statsRow] = await Promise.all([
      this.db.prepare(
        `SELECT u.id, u.name, u.email, u.username, u.role, im.status as membership_status, im.joined_at,
                pp.employee_id, pp.department, pp.designation
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN professor_profiles pp ON pp.user_id = u.id AND pp.institution_id = im.institution_id
         WHERE im.institution_id = ? AND im.role = 'professor'
         ORDER BY im.status ASC, u.name ASC`
      ).bind(institutionId).all<any>(),
      this.db.prepare(
        `SELECT u.id, u.name, u.email, u.username, u.register_number, u.department, u.academic_year, u.section, im.status as membership_status
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
         ORDER BY u.name ASC
         LIMIT 100`
      ).bind(institutionId).all<any>(),
      this.db.prepare(
        `SELECT
           (SELECT COUNT(*) FROM institution_members WHERE institution_id = ? AND role = 'student' AND status = 'active') as student_count,
           (SELECT COUNT(*) FROM institution_members WHERE institution_id = ? AND role = 'professor' AND status = 'active') as professor_count,
           (SELECT COUNT(*) FROM batches WHERE institution_id = ? AND status = 'active') as batch_count,
           (SELECT COUNT(*) FROM assignments WHERE institution_id = ? AND status = 'published') as assignment_count`
      ).bind(institutionId, institutionId, institutionId, institutionId).first<any>()
    ]);

    return {
      institution: inst,
      stats: statsRow,
      professors: professors || [],
      students: students || []
    };
  }

  async assignProfessor(
    institutionId: string,
    payload: { user_id?: string; email?: string; employee_id?: string; department?: string; designation?: string }
  ) {
    const inst = await this.db.prepare(`SELECT id FROM institutions WHERE id = ?`).bind(institutionId).first<any>();
    if (!inst) return { error: 'Institution not found', status: 404 };

    let targetUser: any = null;
    if (payload.user_id) {
      targetUser = await this.db.prepare(`SELECT id, name, email, role FROM users WHERE id = ?`).bind(payload.user_id).first<any>();
    } else if (payload.email) {
      targetUser = await this.db.prepare(`SELECT id, name, email, role FROM users WHERE LOWER(email) = LOWER(?)`).bind(payload.email.trim()).first<any>();
    }

    if (!targetUser) {
      return { error: 'User account not found. Ask the user to register first, or check the email.', status: 404 };
    }
    if (targetUser.role === 'super_admin') {
      return { error: 'Cannot modify a Super Admin account role via institution assignment.', status: 400 };
    }

    const now = new Date().toISOString();
    await this.db.batch([
      this.db.prepare(`UPDATE users SET role = 'professor', updated_at = ? WHERE id = ?`).bind(now, targetUser.id),
      this.db.prepare(
        `INSERT INTO institution_members (id, institution_id, user_id, role, status, joined_at, updated_at)
         VALUES (?, ?, ?, 'professor', 'active', ?, ?)
         ON CONFLICT(institution_id, user_id) DO UPDATE SET
           role = 'professor',
           status = 'active',
           updated_at = excluded.updated_at`
      ).bind(`im_${crypto.randomUUID()}`, institutionId, targetUser.id, now, now),
      this.db.prepare(
        `INSERT INTO professor_profiles (id, user_id, institution_id, employee_id, department, designation, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           institution_id = excluded.institution_id,
           employee_id = COALESCE(excluded.employee_id, professor_profiles.employee_id),
           department = COALESCE(excluded.department, professor_profiles.department),
           designation = COALESCE(excluded.designation, professor_profiles.designation),
           updated_at = excluded.updated_at`
      ).bind(
        `prof_${crypto.randomUUID()}`,
        targetUser.id,
        institutionId,
        payload.employee_id?.trim() || null,
        payload.department?.trim() || null,
        payload.designation?.trim() || 'Professor',
        now,
        now
      )
    ]);

    return { user: { id: targetUser.id, name: targetUser.name, email: targetUser.email, role: 'professor' } };
  }

  async revokeProfessor(institutionId: string, userId: string) {
    const targetUser = await this.db.prepare(`SELECT id, role FROM users WHERE id = ?`).bind(userId).first<any>();
    if (!targetUser) return { error: 'User not found', status: 404 };
    if (targetUser.role === 'super_admin') return { error: 'Cannot revoke Super Admin', status: 403 };

    const now = new Date().toISOString();
    await this.db.batch([
      this.db.prepare(
        `UPDATE institution_members SET status = 'revoked', updated_at = ?
         WHERE institution_id = ? AND user_id = ? AND role = 'professor'`
      ).bind(now, institutionId, userId),
      this.db.prepare(
        `UPDATE users SET role = 'student', updated_at = ? WHERE id = ? AND role = 'professor'`
      ).bind(now, userId)
    ]);

    return { revoked: true };
  }

  async assignStudent(
    institutionId: string,
    payload: { user_id?: string; email?: string; register_number?: string; department?: string; academic_year?: string; section?: string }
  ) {
    const inst = await this.db.prepare(`SELECT id FROM institutions WHERE id = ?`).bind(institutionId).first<any>();
    if (!inst) return { error: 'Institution not found', status: 404 };

    let targetUser: any = null;
    if (payload.user_id) {
      targetUser = await this.db.prepare(`SELECT id, name, email, role FROM users WHERE id = ?`).bind(payload.user_id).first<any>();
    } else if (payload.email) {
      targetUser = await this.db.prepare(`SELECT id, name, email, role FROM users WHERE LOWER(email) = LOWER(?)`).bind(payload.email.trim()).first<any>();
    }

    if (!targetUser) return { error: 'Student user not found', status: 404 };

    const now = new Date().toISOString();
    await this.db.batch([
      this.db.prepare(
        `UPDATE users
         SET register_number = COALESCE(?, register_number),
             department = COALESCE(?, department),
             academic_year = COALESCE(?, academic_year),
             section = COALESCE(?, section),
             updated_at = ?
         WHERE id = ?`
      ).bind(
        payload.register_number?.trim() || null,
        payload.department?.trim() || null,
        payload.academic_year?.trim() || null,
        payload.section?.trim() || null,
        now,
        targetUser.id
      ),
      this.db.prepare(
        `INSERT INTO institution_members (id, institution_id, user_id, role, status, joined_at, updated_at)
         VALUES (?, ?, ?, 'student', 'active', ?, ?)
         ON CONFLICT(institution_id, user_id) DO UPDATE SET
           status = 'active',
           updated_at = excluded.updated_at`
      ).bind(`im_${crypto.randomUUID()}`, institutionId, targetUser.id, now, now)
    ]);

    return { user: targetUser };
  }

  async searchUsers(query: string) {
    const q = `%${query.trim().toLowerCase()}%`;
    const { results } = await this.db.prepare(
      `SELECT u.id, u.name, u.email, u.username, u.role, u.register_number, u.department,
              im.institution_id, i.name as institution_name
       FROM users u
       LEFT JOIN institution_members im ON im.user_id = u.id AND im.status = 'active'
       LEFT JOIN institutions i ON i.id = im.institution_id
       WHERE LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(u.username, '')) LIKE ? OR LOWER(COALESCE(u.register_number, '')) LIKE ?
       ORDER BY u.name ASC
       LIMIT 25`
    ).bind(q, q, q, q).all<any>();
    return results || [];
  }

  async listAuditLogs(institutionId?: string, limit = 50) {
    if (institutionId) {
      const { results } = await this.db.prepare(
        `SELECT al.*, u.name as actor_name, u.email as actor_email
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_id
         WHERE al.institution_id = ?
         ORDER BY al.created_at DESC
         LIMIT ?`
      ).bind(institutionId, limit).all<any>();
      return results || [];
    }
    const { results } = await this.db.prepare(
      `SELECT al.*, u.name as actor_name, u.email as actor_email, i.name as institution_name
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       LEFT JOIN institutions i ON i.id = al.institution_id
       ORDER BY al.created_at DESC
       LIMIT ?`
    ).bind(limit).all<any>();
    return results || [];
  }

  async listUsers(filters: { role?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 25));
    const offset = (page - 1) * limit;

    const where: string[] = ['1=1'];
    const params: any[] = [];
    if (filters.role && filters.role !== 'all') {
      where.push('u.role = ?');
      params.push(filters.role);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push(`(LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(u.username, '')) LIKE ?)`);
      params.push(q, q, q);
    }

    const [countRow, { results }] = await Promise.all([
      this.db.prepare(`SELECT COUNT(*) as total FROM users u WHERE ${where.join(' AND ')}`).bind(...params).first<{ total: number }>(),
      this.db.prepare(
        `SELECT u.id, u.name, u.email, u.username, u.role, u.register_number, u.department, u.academic_year, u.section, u.created_at,
                im.institution_id, i.name as institution_name, i.code as institution_code
         FROM users u
         LEFT JOIN institution_members im ON im.user_id = u.id AND im.status = 'active'
         LEFT JOIN institutions i ON i.id = im.institution_id
         WHERE ${where.join(' AND ')}
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`
      ).bind(...params, limit, offset).all<any>()
    ]);

    return {
      users: results || [],
      pagination: {
        page,
        limit,
        total: countRow?.total || 0,
        total_pages: Math.max(1, Math.ceil((countRow?.total || 0) / limit))
      }
    };
  }

  async getSystemHealth() {
    const [totalProbs, byPlatform, syncStates, syncLogs, syncStats, platformStats] = await Promise.all([
      this.db.prepare('SELECT COUNT(*) as total, SUM(CASE WHEN COALESCE(is_paid_only, 0) = 0 THEN 1 ELSE 0 END) as free_total FROM practice_problems').first<any>(),
      this.db.prepare('SELECT platform, COUNT(*) as total, SUM(CASE WHEN COALESCE(is_paid_only, 0) = 0 THEN 1 ELSE 0 END) as free_count FROM practice_problems GROUP BY platform ORDER BY total DESC').all<any>(),
      this.db.prepare('SELECT * FROM catalog_sync_state ORDER BY platform ASC').all<any>(),
      this.db.prepare('SELECT * FROM catalog_sync_logs ORDER BY started_at DESC LIMIT 30').all<any>(),
      this.db.prepare(
        `SELECT
           SUM(CASE WHEN status = 'completed' OR status = 'partial' THEN 1 ELSE 0 END) as success_count,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count
         FROM catalog_sync_logs`
      ).first<any>(),
      this.db.prepare(
        `SELECT
           (SELECT COUNT(*) FROM users) as total_users,
           (SELECT COUNT(*) FROM institutions WHERE status = 'active') as total_institutions,
           (SELECT COUNT(*) FROM institution_members WHERE role = 'professor' AND status = 'active') as total_professors,
           (SELECT COUNT(*) FROM institution_members WHERE role = 'student' AND status = 'active') as total_enrolled_students,
           (SELECT COUNT(*) FROM assignments WHERE status = 'published') as total_assignments`
      ).first<any>()
    ]);

    return {
      catalog: {
        total_problems: totalProbs?.total || 0,
        free_problems: totalProbs?.free_total || 0,
        by_platform: byPlatform.results || [],
        sync_states: syncStates.results || [],
        sync_logs: syncLogs.results || [],
        success_sync_count: syncStats?.success_count || 0,
        failed_sync_count: syncStats?.failed_count || 0,
        cron_schedule: 'Every 12 hours (0 */12 * * *)'
      },
      platform: platformStats || {}
    };
  }
}
