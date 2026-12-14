import { D1Database } from '@cloudflare/workers-types';
import { PracticeService } from './practice';

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export class ProfessorService {
  constructor(private db: D1Database) {}

  private dateDaysAgo(days: number): string {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().split('T')[0];
  }

  private resolveDateRange(period?: string, startDate?: string, endDate?: string): { start: string; end: string } {
    const today = new Date().toISOString().split('T')[0];
    if (startDate && endDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return { start: startDate, end: endDate };
    }
    const days = period === '7d' ? 7 : period === '90d' ? 90 : 30;
    return { start: this.dateDaysAgo(days - 1), end: today };
  }

  /**
   * Ensures a student belongs to the professor's institution (prevents IDOR).
   */
  async assertStudentInInstitution(institutionId: string, studentId: string): Promise<boolean> {
    const row = await this.db.prepare(
      `SELECT 1 FROM institution_members WHERE institution_id = ? AND user_id = ? AND role = 'student' AND status = 'active' LIMIT 1`
    ).bind(institutionId, studentId).first();
    return Boolean(row);
  }

  async assertBatchInInstitution(institutionId: string, batchId: string): Promise<any | null> {
    return this.db.prepare(
      `SELECT * FROM batches WHERE id = ? AND institution_id = ? LIMIT 1`
    ).bind(batchId, institutionId).first<any>();
  }

  async assertAssignmentInInstitution(institutionId: string, assignmentId: string): Promise<any | null> {
    return this.db.prepare(
      `SELECT * FROM assignments WHERE id = ? AND institution_id = ? LIMIT 1`
    ).bind(assignmentId, institutionId).first<any>();
  }

  // =========================================================
  // 1. OVERVIEW
  // =========================================================
  async getOverview(institutionId: string) {
    const sevenDaysAgo = this.dateDaysAgo(6);
    const fourteenDaysAgo = this.dateDaysAgo(13);

    const [inst, counts, latestStats, weeklyTrend, recentAssignments, inactiveStudents, topStudents] = await Promise.all([
      this.db.prepare(`SELECT id, name, code, city, state, country FROM institutions WHERE id = ?`).bind(institutionId).first<any>(),
      this.db.prepare(
        `SELECT
          (SELECT COUNT(*) FROM institution_members WHERE institution_id = ? AND role = 'student' AND status = 'active') as total_students,
          (SELECT COUNT(*) FROM batches WHERE institution_id = ? AND status = 'active') as total_batches,
          (SELECT COUNT(*) FROM assignments WHERE institution_id = ? AND status = 'published') as active_assignments,
          (SELECT COUNT(*) FROM assignment_progress ap JOIN assignments a ON a.id = ap.assignment_id WHERE a.institution_id = ? AND ap.status = 'overdue') as overdue_submissions`
      ).bind(institutionId, institutionId, institutionId, institutionId).first<any>(),
      this.db.prepare(
        `WITH inst_students AS (
           SELECT user_id FROM institution_members WHERE institution_id = ? AND role = 'student' AND status = 'active'
         ),
         latest_snap AS (
           SELECT s.user_id, s.platform, s.total_solved, s.current_streak,
                  ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s
           JOIN inst_students ist ON ist.user_id = s.user_id
           JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
         ),
         per_student AS (
           SELECT user_id, SUM(total_solved) as solved, MAX(current_streak) as streak
           FROM latest_snap WHERE rn = 1 GROUP BY user_id
         ),
         recent_active AS (
           SELECT DISTINCT ar.user_id
           FROM activity_records ar
           JOIN inst_students ist ON ist.user_id = ar.user_id
           WHERE ar.activity_date >= ? AND (ar.problems_solved > 0 OR ar.submissions > 0)
         )
         SELECT
           COALESCE(SUM(ps.solved), 0) as total_problems_solved,
           COALESCE(AVG(ps.solved), 0) as avg_problems_per_student,
           (SELECT COUNT(*) FROM recent_active) as active_students_7d
         FROM inst_students ist
         LEFT JOIN per_student ps ON ps.user_id = ist.user_id`
      ).bind(institutionId, sevenDaysAgo).first<any>(),
      this.db.prepare(
        `SELECT ar.activity_date as date, SUM(ar.problems_solved) as problems_solved, SUM(ar.submissions) as submissions, COUNT(DISTINCT ar.user_id) as active_students
         FROM activity_records ar
         JOIN institution_members im ON im.user_id = ar.user_id AND im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
         WHERE ar.activity_date >= ?
         GROUP BY ar.activity_date
         ORDER BY ar.activity_date ASC`
      ).bind(institutionId, fourteenDaysAgo).all<any>(),
      this.db.prepare(
        `SELECT a.id, a.title, a.platform, a.difficulty, a.status, a.due_date, a.is_mandatory,
                COUNT(ap.id) as total_assigned,
                SUM(CASE WHEN ap.status = 'completed' THEN 1 ELSE 0 END) as completed_count,
                SUM(CASE WHEN ap.status = 'overdue' THEN 1 ELSE 0 END) as overdue_count
         FROM assignments a
         LEFT JOIN assignment_progress ap ON ap.assignment_id = a.id
         WHERE a.institution_id = ? AND a.status != 'cancelled'
         GROUP BY a.id
         ORDER BY a.created_at DESC
         LIMIT 5`
      ).bind(institutionId).all<any>(),
      this.db.prepare(
        `SELECT u.id, u.name, u.username, u.register_number, u.department, u.academic_year, u.section,
                MAX(ar.activity_date) as last_activity_date
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN activity_records ar ON ar.user_id = u.id AND (ar.problems_solved > 0 OR ar.submissions > 0)
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
         GROUP BY u.id
         HAVING last_activity_date IS NULL OR last_activity_date < ?
         ORDER BY last_activity_date ASC
         LIMIT 8`
      ).bind(institutionId, sevenDaysAgo).all<any>(),
      this.db.prepare(
        `WITH latest_snap AS (
           SELECT s.user_id, s.platform, s.total_solved, s.current_streak,
                  ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s
           JOIN institution_members im ON im.user_id = s.user_id AND im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
           JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
         )
         SELECT u.id, u.name, u.username, u.register_number, u.department, u.academic_year,
                COALESCE(SUM(ls.total_solved), 0) as total_solved,
                COALESCE(MAX(ls.current_streak), 0) as current_streak
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN latest_snap ls ON ls.user_id = u.id AND ls.rn = 1
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
         GROUP BY u.id
         ORDER BY total_solved DESC, current_streak DESC
         LIMIT 5`
      ).bind(institutionId, institutionId).all<any>()
    ]);

    const totalStudents = counts?.total_students || 0;
    const active7d = latestStats?.active_students_7d || 0;

    return {
      institution: inst,
      metrics: {
        total_students: totalStudents,
        active_students_7d: active7d,
        inactive_students_7d: Math.max(0, totalStudents - active7d),
        total_batches: counts?.total_batches || 0,
        active_assignments: counts?.active_assignments || 0,
        overdue_submissions: counts?.overdue_submissions || 0,
        total_problems_solved: latestStats?.total_problems_solved || 0,
        avg_problems_per_student: Math.round((latestStats?.avg_problems_per_student || 0) * 10) / 10
      },
      weekly_trend: weeklyTrend.results || [],
      recent_assignments: recentAssignments.results || [],
      inactive_students: inactiveStudents.results || [],
      top_students: topStudents.results || []
    };
  }

  // =========================================================
  // 2. STUDENT MANAGEMENT
  // =========================================================
  async listStudents(
    institutionId: string,
    filters: {
      search?: string;
      department?: string;
      academic_year?: string;
      section?: string;
      batch_id?: string;
      activity_status?: 'all' | 'active' | 'inactive';
      page?: number;
      limit?: number;
    }
  ) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));
    const offset = (page - 1) * limit;
    const sevenDaysAgo = this.dateDaysAgo(6);

    const whereClauses: string[] = [
      `im.institution_id = ?`,
      `im.role = 'student'`,
      `im.status = 'active'`
    ];
    const params: any[] = [institutionId];

    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      whereClauses.push(`(LOWER(u.name) LIKE ? OR LOWER(COALESCE(u.username, '')) LIKE ? OR LOWER(COALESCE(u.register_number, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)`);
      params.push(q, q, q, q);
    }
    if (filters.department?.trim()) {
      whereClauses.push(`LOWER(COALESCE(u.department, '')) = LOWER(?)`);
      params.push(filters.department.trim());
    }
    if (filters.academic_year?.trim()) {
      whereClauses.push(`LOWER(COALESCE(u.academic_year, '')) = LOWER(?)`);
      params.push(filters.academic_year.trim());
    }
    if (filters.section?.trim()) {
      whereClauses.push(`LOWER(COALESCE(u.section, '')) = LOWER(?)`);
      params.push(filters.section.trim());
    }
    if (filters.batch_id?.trim()) {
      whereClauses.push(`EXISTS (SELECT 1 FROM batch_students bs WHERE bs.student_id = u.id AND bs.batch_id = ? AND bs.institution_id = ?)`);
      params.push(filters.batch_id.trim(), institutionId);
    }

    const havingClause =
      filters.activity_status === 'active'
        ? `HAVING last_activity_date >= '${sevenDaysAgo}'`
        : filters.activity_status === 'inactive'
        ? `HAVING last_activity_date IS NULL OR last_activity_date < '${sevenDaysAgo}'`
        : '';

    const whereSql = whereClauses.join(' AND ');

    const countRow = await this.db.prepare(
      `SELECT COUNT(*) as total FROM (
         SELECT u.id, MAX(CASE WHEN ar.problems_solved > 0 OR ar.submissions > 0 THEN ar.activity_date ELSE NULL END) as last_activity_date
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN activity_records ar ON ar.user_id = u.id
         WHERE ${whereSql}
         GROUP BY u.id
         ${havingClause}
       )`
    ).bind(...params).first<{ total: number }>();

    const { results: students } = await this.db.prepare(
      `WITH latest_snap AS (
         SELECT s.user_id, s.platform, s.total_solved, s.easy_solved, s.medium_solved, s.hard_solved,
                s.current_streak, s.longest_streak, s.rating,
                ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
         FROM stat_snapshots s
         JOIN institution_members im2 ON im2.user_id = s.user_id AND im2.institution_id = ? AND im2.role = 'student' AND im2.status = 'active'
         JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
       ),
       snap_agg AS (
         SELECT user_id,
                SUM(total_solved) as total_solved,
                SUM(easy_solved) as easy_solved,
                SUM(medium_solved) as medium_solved,
                SUM(hard_solved) as hard_solved,
                MAX(current_streak) as current_streak,
                MAX(longest_streak) as longest_streak
         FROM latest_snap WHERE rn = 1 GROUP BY user_id
       ),
       plat_agg AS (
         SELECT user_id,
                GROUP_CONCAT(platform) as connected_platforms,
                COUNT(*) as platform_count
         FROM platform_accounts
         WHERE connection_status = 'connected'
         GROUP BY user_id
       ),
       act_agg AS (
         SELECT user_id, MAX(activity_date) as last_activity_date
         FROM activity_records
         WHERE problems_solved > 0 OR submissions > 0
         GROUP BY user_id
       )
       SELECT u.id, u.name, u.username, u.email, u.register_number, u.department, u.academic_year, u.section, u.image,
              COALESCE(sa.total_solved, 0) as total_solved,
              COALESCE(sa.easy_solved, 0) as easy_solved,
              COALESCE(sa.medium_solved, 0) as medium_solved,
              COALESCE(sa.hard_solved, 0) as hard_solved,
              COALESCE(sa.current_streak, 0) as current_streak,
              COALESCE(sa.longest_streak, 0) as longest_streak,
              COALESCE(pa.connected_platforms, '') as connected_platforms,
              COALESCE(pa.platform_count, 0) as platform_count,
              aa.last_activity_date
       FROM institution_members im
       JOIN users u ON u.id = im.user_id
       LEFT JOIN snap_agg sa ON sa.user_id = u.id
       LEFT JOIN plat_agg pa ON pa.user_id = u.id
       LEFT JOIN act_agg aa ON aa.user_id = u.id
       WHERE ${whereSql}
       ${filters.activity_status === 'active' ? `AND aa.last_activity_date >= '${sevenDaysAgo}'` : filters.activity_status === 'inactive' ? `AND (aa.last_activity_date IS NULL OR aa.last_activity_date < '${sevenDaysAgo}')` : ''}
       ORDER BY total_solved DESC, u.name ASC
       LIMIT ? OFFSET ?`
    ).bind(institutionId, ...params, limit, offset).all<any>();

    // Also return distinct filter options for this institution
    const [depts, years, sections] = await Promise.all([
      this.db.prepare(
        `SELECT DISTINCT u.department FROM institution_members im JOIN users u ON u.id = im.user_id
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active' AND u.department IS NOT NULL AND u.department != '' ORDER BY u.department`
      ).bind(institutionId).all<{ department: string }>(),
      this.db.prepare(
        `SELECT DISTINCT u.academic_year FROM institution_members im JOIN users u ON u.id = im.user_id
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active' AND u.academic_year IS NOT NULL AND u.academic_year != '' ORDER BY u.academic_year`
      ).bind(institutionId).all<{ academic_year: string }>(),
      this.db.prepare(
        `SELECT DISTINCT u.section FROM institution_members im JOIN users u ON u.id = im.user_id
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active' AND u.section IS NOT NULL AND u.section != '' ORDER BY u.section`
      ).bind(institutionId).all<{ section: string }>()
    ]);

    return {
      students: (students || []).map(s => ({
        ...s,
        connected_platforms: s.connected_platforms ? String(s.connected_platforms).split(',').filter(Boolean) : [],
        is_active: Boolean(s.last_activity_date && s.last_activity_date >= sevenDaysAgo)
      })),
      pagination: {
        page,
        limit,
        total: countRow?.total || 0,
        total_pages: Math.max(1, Math.ceil((countRow?.total || 0) / limit))
      },
      filter_options: {
        departments: (depts.results || []).map(d => d.department),
        academic_years: (years.results || []).map(y => y.academic_year),
        sections: (sections.results || []).map(sec => sec.section)
      }
    };
  }

  async getStudentDetail(institutionId: string, studentId: string) {
    const isMember = await this.assertStudentInInstitution(institutionId, studentId);
    if (!isMember) return null;

    const thirtyDaysAgo = this.dateDaysAgo(29);
    const sevenDaysAgo = this.dateDaysAgo(6);

    const [student, platforms, recentProblems, activity30d, batches, assignments] = await Promise.all([
      this.db.prepare(
        `SELECT u.id, u.name, u.username, u.email, u.register_number, u.department, u.academic_year, u.section,
                u.headline, u.bio, u.image, u.college, u.created_at, im.joined_at
         FROM users u
         JOIN institution_members im ON im.user_id = u.id AND im.institution_id = ?
         WHERE u.id = ?`
      ).bind(institutionId, studentId).first<any>(),
      this.db.prepare(
        `WITH latest_snap AS (
           SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s WHERE s.user_id = ?
         )
         SELECT pa.platform, pa.username, pa.profile_url, pa.connection_status, pa.is_verified,
                pa.last_synced_at, pa.highest_rating, pa.current_rank, pa.contest_count,
                ls.total_solved, ls.easy_solved, ls.medium_solved, ls.hard_solved,
                ls.rating, ls.current_streak, ls.longest_streak, ls.active_days, ls.total_submissions
         FROM platform_accounts pa
         LEFT JOIN latest_snap ls ON ls.platform = pa.platform AND ls.rn = 1
         WHERE pa.user_id = ? AND pa.connection_status = 'connected'`
      ).bind(studentId, studentId).all<any>(),
      this.db.prepare(
        `SELECT p.platform, p.external_problem_id, p.title, p.url, p.difficulty, p.topic, up.solved_at
         FROM user_problems up
         JOIN problems p ON p.id = up.problem_id
         WHERE up.user_id = ?
         ORDER BY up.solved_at DESC
         LIMIT 20`
      ).bind(studentId).all<any>(),
      this.db.prepare(
        `SELECT activity_date as date, SUM(problems_solved) as problems_solved, SUM(submissions) as submissions
         FROM activity_records
         WHERE user_id = ? AND activity_date >= ?
         GROUP BY activity_date
         ORDER BY activity_date ASC`
      ).bind(studentId, thirtyDaysAgo).all<any>(),
      this.db.prepare(
        `SELECT b.id, b.name, b.department, b.academic_year, b.section
         FROM batch_students bs
         JOIN batches b ON b.id = bs.batch_id
         WHERE bs.student_id = ? AND bs.institution_id = ? AND b.status = 'active'`
      ).bind(studentId, institutionId).all<any>(),
      this.db.prepare(
        `SELECT a.id, a.title, a.platform, a.difficulty, a.due_date, a.is_mandatory, a.status as assignment_status,
                ap.status as progress_status, ap.solved_problems_count, ap.total_problems_count, ap.completed_at, ap.last_verified_at
         FROM assignment_progress ap
         JOIN assignments a ON a.id = ap.assignment_id
         WHERE ap.student_id = ? AND a.institution_id = ? AND a.status = 'published'
         ORDER BY a.due_date DESC`
      ).bind(studentId, institutionId).all<any>()
    ]);

    if (!student) return null;

    const platList = platforms.results || [];
    const totalSolved = platList.reduce((acc, p) => acc + (p.total_solved || 0), 0);
    const easySolved = platList.reduce((acc, p) => acc + (p.easy_solved || 0), 0);
    const mediumSolved = platList.reduce((acc, p) => acc + (p.medium_solved || 0), 0);
    const hardSolved = platList.reduce((acc, p) => acc + (p.hard_solved || 0), 0);
    const currentStreak = platList.reduce((max, p) => Math.max(max, p.current_streak || 0), 0);
    const longestStreak = platList.reduce((max, p) => Math.max(max, p.longest_streak || 0), 0);

    const activityRows = activity30d.results || [];
    const weeklySolved = activityRows.filter(a => a.date >= sevenDaysAgo).reduce((s, a) => s + (a.problems_solved || 0), 0);
    const monthlySolved = activityRows.reduce((s, a) => s + (a.problems_solved || 0), 0);

    return {
      student,
      summary: {
        total_solved: totalSolved,
        easy_solved: easySolved,
        medium_solved: mediumSolved,
        hard_solved: hardSolved,
        current_streak: currentStreak,
        longest_streak: longestStreak,
        weekly_solved: weeklySolved,
        monthly_solved: monthlySolved,
        connected_platforms_count: platList.length
      },
      platforms: platList,
      batches: batches.results || [],
      recent_problems: recentProblems.results || [],
      activity_30d: activityRows,
      assignments: assignments.results || []
    };
  }

  // =========================================================
  // 3. BATCH MANAGEMENT
  // =========================================================
  async listBatches(institutionId: string, filters: { search?: string; department?: string; academic_year?: string; status?: string }) {
    const where: string[] = [`b.institution_id = ?`];
    const params: any[] = [institutionId];

    if (filters.status && filters.status !== 'all') {
      where.push(`b.status = ?`);
      params.push(filters.status);
    } else if (!filters.status) {
      where.push(`b.status = 'active'`);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push(`(LOWER(b.name) LIKE ? OR LOWER(b.department) LIKE ? OR LOWER(COALESCE(b.description, '')) LIKE ?)`);
      params.push(q, q, q);
    }
    if (filters.department?.trim()) {
      where.push(`LOWER(b.department) = LOWER(?)`);
      params.push(filters.department.trim());
    }
    if (filters.academic_year?.trim()) {
      where.push(`LOWER(b.academic_year) = LOWER(?)`);
      params.push(filters.academic_year.trim());
    }

    const { results } = await this.db.prepare(
      `WITH student_asgn AS (
         SELECT bs.batch_id,
                bs.student_id,
                COALESCE(SUM(ap.total_problems_count), 0) as assigned_count,
                COALESCE(SUM(ap.solved_problems_count), 0) as completed_count
         FROM batch_students bs
         LEFT JOIN assignment_progress ap ON ap.student_id = bs.student_id
         LEFT JOIN assignments a ON a.id = ap.assignment_id AND a.institution_id = ? AND a.status = 'published'
         WHERE bs.institution_id = ?
         GROUP BY bs.batch_id, bs.student_id
       ),
       batch_unique_probs AS (
         SELECT b.id as batch_id, COUNT(DISTINCT aprobs.id) as unique_assigned_problems
         FROM batches b
         LEFT JOIN assignment_targets atgt ON atgt.batch_id = b.id AND atgt.target_type = 'batch'
         LEFT JOIN assignments a ON a.id = atgt.assignment_id AND a.institution_id = ? AND a.status = 'published'
         LEFT JOIN assignment_problems aprobs ON aprobs.assignment_id = a.id
         WHERE b.institution_id = ?
         GROUP BY b.id
       )
       SELECT b.*,
              COUNT(DISTINCT bs.student_id) as student_count,
              COALESCE(bup.unique_assigned_problems, 0) as assigned_problems_count,
              COALESCE(SUM(sa.completed_count), 0) as completed_problems_count,
              COALESCE(SUM(CASE WHEN sa.assigned_count > sa.completed_count THEN sa.assigned_count - sa.completed_count ELSE 0 END), 0) as pending_problems_count,
              COALESCE(ROUND(AVG(
                CASE WHEN sa.assigned_count > 0 THEN (sa.completed_count * 100.0 / sa.assigned_count) ELSE 0 END
              ), 1), 0) as avg_completion_pct
       FROM batches b
       LEFT JOIN batch_students bs ON bs.batch_id = b.id
       LEFT JOIN student_asgn sa ON sa.batch_id = b.id AND sa.student_id = bs.student_id
       LEFT JOIN batch_unique_probs bup ON bup.batch_id = b.id
       WHERE ${where.join(' AND ')}
       GROUP BY b.id
       ORDER BY b.created_at DESC`
    ).bind(institutionId, institutionId, institutionId, institutionId, ...params).all<any>();

    return results || [];
  }

  async createBatch(
    institutionId: string,
    createdBy: string,
    payload: { name: string; department: string; academic_year: string; section?: string; description?: string }
  ) {
    const id = `batch_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    await this.db.prepare(
      `INSERT INTO batches (id, institution_id, name, department, academic_year, section, description, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).bind(
      id,
      institutionId,
      payload.name.trim(),
      payload.department.trim(),
      payload.academic_year.trim(),
      payload.section?.trim() || null,
      payload.description?.trim() || null,
      createdBy,
      now,
      now
    ).run();

    return this.db.prepare(`SELECT * FROM batches WHERE id = ?`).bind(id).first<any>();
  }

  async updateBatch(
    institutionId: string,
    batchId: string,
    payload: { name?: string; department?: string; academic_year?: string; section?: string; description?: string; status?: 'active' | 'archived' }
  ) {
    const existing = await this.assertBatchInInstitution(institutionId, batchId);
    if (!existing) return null;

    const now = new Date().toISOString();
    await this.db.prepare(
      `UPDATE batches
       SET name = COALESCE(?, name),
           department = COALESCE(?, department),
           academic_year = COALESCE(?, academic_year),
           section = COALESCE(?, section),
           description = COALESCE(?, description),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ? AND institution_id = ?`
    ).bind(
      payload.name?.trim() || null,
      payload.department?.trim() || null,
      payload.academic_year?.trim() || null,
      payload.section !== undefined ? (payload.section?.trim() || null) : null,
      payload.description !== undefined ? (payload.description?.trim() || null) : null,
      payload.status || null,
      now,
      batchId,
      institutionId
    ).run();

    return this.db.prepare(`SELECT * FROM batches WHERE id = ?`).bind(batchId).first<any>();
  }

  async deleteBatch(institutionId: string, batchId: string, hardDelete = false) {
    const existing = await this.assertBatchInInstitution(institutionId, batchId);
    if (!existing) return false;
    if (hardDelete) {
      await this.db.prepare(`DELETE FROM batches WHERE id = ? AND institution_id = ?`).bind(batchId, institutionId).run();
    } else {
      await this.db.prepare(`UPDATE batches SET status = 'archived', updated_at = ? WHERE id = ? AND institution_id = ?`)
        .bind(new Date().toISOString(), batchId, institutionId).run();
    }
    return true;
  }

  async getBatchDetail(institutionId: string, batchId: string) {
    const batch = await this.assertBatchInInstitution(institutionId, batchId);
    if (!batch) return null;

    const sevenDaysAgo = this.dateDaysAgo(6);

    const [{ results: students }, uniqueProbRow] = await Promise.all([
      this.db.prepare(
        `WITH student_asgn AS (
           SELECT ap.student_id,
                  COALESCE(SUM(ap.total_problems_count), 0) as assigned_problems_count,
                  COALESCE(SUM(ap.solved_problems_count), 0) as completed_problems_count
           FROM assignment_progress ap
           JOIN assignments a ON a.id = ap.assignment_id AND a.institution_id = ? AND a.status = 'published'
           GROUP BY ap.student_id
         ),
         act_agg AS (
           SELECT user_id, MAX(activity_date) as last_activity_date
           FROM activity_records WHERE problems_solved > 0 OR submissions > 0
           GROUP BY user_id
         )
         SELECT u.id, u.name, u.username, u.email, u.register_number, u.department, u.academic_year, u.section,
                bs.added_at,
                COALESCE(sa.assigned_problems_count, 0) as assigned_problems_count,
                COALESCE(sa.completed_problems_count, 0) as completed_problems_count,
                MAX(0, COALESCE(sa.assigned_problems_count, 0) - COALESCE(sa.completed_problems_count, 0)) as pending_problems_count,
                CASE WHEN COALESCE(sa.assigned_problems_count, 0) > 0
                  THEN ROUND((COALESCE(sa.completed_problems_count, 0) * 100.0) / sa.assigned_problems_count, 1)
                  ELSE 0 END as completion_pct,
                aa.last_activity_date
         FROM batch_students bs
         JOIN users u ON u.id = bs.student_id
         LEFT JOIN student_asgn sa ON sa.student_id = u.id
         LEFT JOIN act_agg aa ON aa.user_id = u.id
         WHERE bs.batch_id = ? AND bs.institution_id = ?
         ORDER BY completion_pct DESC, completed_problems_count DESC, u.name ASC`
      ).bind(institutionId, batchId, institutionId).all<any>(),
      this.db.prepare(
        `SELECT COUNT(DISTINCT aprobs.id) as unique_assigned_problems
         FROM assignment_targets atgt
         JOIN assignments a ON a.id = atgt.assignment_id AND a.institution_id = ? AND a.status = 'published'
         JOIN assignment_problems aprobs ON aprobs.assignment_id = a.id
         WHERE atgt.batch_id = ? AND atgt.target_type = 'batch'`
      ).bind(institutionId, batchId).first<{ unique_assigned_problems: number }>()
    ]);

    const list = students || [];
    const totalCompleted = list.reduce((s, st) => s + (st.completed_problems_count || 0), 0);
    const totalPending = list.reduce((s, st) => s + (st.pending_problems_count || 0), 0);
    const avgCompletion = list.length > 0
      ? Math.round((list.reduce((s, st) => s + (st.completion_pct || 0), 0) / list.length) * 10) / 10
      : 0;
    const activeCount = list.filter(st => st.last_activity_date && st.last_activity_date >= sevenDaysAgo).length;

    return {
      batch,
      summary: {
        student_count: list.length,
        active_students: activeCount,
        assigned_problems_count: uniqueProbRow?.unique_assigned_problems || 0,
        completed_problems_count: totalCompleted,
        pending_problems_count: totalPending,
        avg_completion_pct: avgCompletion
      },
      students: list.map(s => ({
        ...s,
        is_active: Boolean(s.last_activity_date && s.last_activity_date >= sevenDaysAgo)
      }))
    };
  }

  async addStudentsToBatch(institutionId: string, batchId: string, studentIds: string[], addedBy: string) {
    const batch = await this.assertBatchInInstitution(institutionId, batchId);
    if (!batch) return null;

    const uniqueIds = Array.from(new Set(studentIds)).filter(Boolean);
    if (uniqueIds.length === 0) return { added: 0 };

    // Verify all students belong to this institution
    const placeholders = uniqueIds.map(() => '?').join(',');
    const { results: validMembers } = await this.db.prepare(
      `SELECT user_id FROM institution_members
       WHERE institution_id = ? AND role = 'student' AND status = 'active' AND user_id IN (${placeholders})`
    ).bind(institutionId, ...uniqueIds).all<{ user_id: string }>();

    const validIds = (validMembers || []).map(m => m.user_id);
    if (validIds.length === 0) return { added: 0 };

    const now = new Date().toISOString();
    await this.db.batch(
      validIds.map(sid =>
        this.db.prepare(
          `INSERT OR IGNORE INTO batch_students (id, batch_id, institution_id, student_id, added_by, added_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(`bs_${crypto.randomUUID()}`, batchId, institutionId, sid, addedBy, now)
      )
    );

    return { added: validIds.length };
  }

  async removeStudentFromBatch(institutionId: string, batchId: string, studentId: string) {
    const batch = await this.assertBatchInInstitution(institutionId, batchId);
    if (!batch) return false;
    await this.db.prepare(
      `DELETE FROM batch_students WHERE batch_id = ? AND student_id = ? AND institution_id = ?`
    ).bind(batchId, studentId, institutionId).run();
    return true;
  }

  // =========================================================
  // 4. PROBLEM SEARCH & ASSIGNMENTS
  // =========================================================
  async searchCatalogProblems(filters: {
    platform?: string;
    difficulty?: string;
    topic?: string | null;
    search?: string;
    limit?: number;
  }) {
    await new PracticeService(this.db).ensureCatalogSeeded();
    const limit = Math.min(100, Math.max(1, filters.limit || 50));
    const where: string[] = [`COALESCE(is_paid_only, 0) = 0`];
    const params: any[] = [];

    if (filters.platform && filters.platform !== 'all') {
      where.push(`LOWER(platform) = LOWER(?)`);
      params.push(filters.platform);
    } else {
      where.push(`LOWER(platform) IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks')`);
    }
    if (filters.difficulty && filters.difficulty !== 'all') {
      where.push(`LOWER(difficulty) = LOWER(?)`);
      params.push(filters.difficulty);
    }
    if (filters.topic?.trim()) {
      where.push(`(LOWER(topic) LIKE ? OR LOWER(COALESCE(topic_tags, '')) LIKE ?)`);
      const tq = `%${filters.topic.trim().toLowerCase()}%`;
      params.push(tq, tq);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push(`(LOWER(title) LIKE ? OR LOWER(external_problem_id) LIKE ? OR LOWER(COALESCE(slug, '')) LIKE ?)`);
      params.push(q, q, q);
    }

    const { results: practiceRows } = await this.db.prepare(
      `SELECT id as practice_problem_id, NULL as catalog_problem_id, platform, external_problem_id, title, slug, url, difficulty, topic
       FROM practice_problems
       WHERE ${where.join(' AND ')}
       ORDER BY title ASC
       LIMIT ?`
    ).bind(...params, limit).all<any>();

    if ((practiceRows || []).length >= limit) {
      return practiceRows;
    }

    // Fallback/supplement from `problems` table (actual synced problems)
    const remaining = limit - (practiceRows || []).length;
    const pWhere: string[] = [`url IS NOT NULL AND url != ''`];
    const pParams: any[] = [];
    if (filters.platform && filters.platform !== 'all') {
      pWhere.push(`LOWER(platform) = LOWER(?)`);
      pParams.push(filters.platform);
    } else {
      pWhere.push(`LOWER(platform) IN ('leetcode', 'codechef', 'codeforces', 'geeksforgeeks')`);
    }
    if (filters.difficulty && filters.difficulty !== 'all') {
      pWhere.push(`LOWER(difficulty) = LOWER(?)`);
      pParams.push(filters.difficulty);
    }
    if (filters.topic?.trim()) {
      pWhere.push(`LOWER(COALESCE(topic, '')) LIKE ?`);
      pParams.push(`%${filters.topic.trim().toLowerCase()}%`);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      pWhere.push(`(LOWER(title) LIKE ? OR LOWER(external_problem_id) LIKE ?)`);
      pParams.push(q, q);
    }

    const { results: problemRows } = await this.db.prepare(
      `SELECT NULL as practice_problem_id, id as catalog_problem_id, platform, external_problem_id, title, slug, url, difficulty, topic
       FROM problems
       WHERE ${pWhere.join(' AND ')}
       ORDER BY title ASC
       LIMIT ?`
    ).bind(...pParams, remaining).all<any>();

    const seen = new Set((practiceRows || []).map(r => `${r.platform}:${r.external_problem_id}`));
    const merged = [...(practiceRows || [])];
    for (const r of problemRows || []) {
      const key = `${r.platform}:${r.external_problem_id}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    }
    return merged;
  }

  async listAssignments(institutionId: string, filters: { status?: string; search?: string }) {
    const where: string[] = [`a.institution_id = ?`];
    const params: any[] = [institutionId];

    if (filters.status && filters.status !== 'all') {
      where.push(`a.status = ?`);
      params.push(filters.status);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push(`(LOWER(a.title) LIKE ? OR LOWER(COALESCE(a.description, '')) LIKE ?)`);
      params.push(q, q);
    }

    const { results } = await this.db.prepare(
      `SELECT a.*,
              u.name as creator_name,
              (SELECT COUNT(*) FROM assignment_problems ap2 WHERE ap2.assignment_id = a.id) as problem_count,
              COUNT(ap.id) as total_assigned,
              SUM(CASE WHEN ap.status = 'completed' THEN 1 ELSE 0 END) as completed_count,
              SUM(CASE WHEN ap.status = 'in_progress' THEN 1 ELSE 0 END) as in_progress_count,
              SUM(CASE WHEN ap.status = 'overdue' THEN 1 ELSE 0 END) as overdue_count,
              SUM(CASE WHEN ap.status = 'not_started' THEN 1 ELSE 0 END) as not_started_count
       FROM assignments a
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN assignment_progress ap ON ap.assignment_id = a.id
       WHERE ${where.join(' AND ')}
       GROUP BY a.id
       ORDER BY a.created_at DESC`
    ).bind(...params).all<any>();

    return results || [];
  }

  async createAssignment(
    institutionId: string,
    createdBy: string,
    payload: {
      title: string;
      description?: string;
      instructions?: string;
      platform: string;
      difficulty?: string;
      is_mandatory?: boolean;
      start_date: string;
      due_date: string;
      publish?: boolean;
      problems: Array<{
        platform: string;
        external_problem_id: string;
        title: string;
        url?: string;
        difficulty: string;
        topic?: string | null;
        practice_problem_id?: string | null;
        catalog_problem_id?: string | null;
      }>;
      batch_ids?: string[];
      student_ids?: string[];
    }
  ) {
    const assignmentId = `asgn_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const status = payload.publish ? 'published' : 'draft';

    await this.db.prepare(
      `INSERT INTO assignments (id, institution_id, created_by, title, description, instructions, platform, difficulty, is_mandatory, status, start_date, due_date, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      assignmentId,
      institutionId,
      createdBy,
      payload.title.trim(),
      payload.description?.trim() || null,
      payload.instructions?.trim() || null,
      payload.platform,
      payload.difficulty || 'Mixed',
      payload.is_mandatory === false ? 0 : 1,
      status,
      payload.start_date,
      payload.due_date,
      payload.publish ? now : null,
      now,
      now
    ).run();

    await this.replaceAssignmentProblemsAndTargets(institutionId, assignmentId, payload.problems, payload.batch_ids || [], payload.student_ids || []);

    if (payload.publish) {
      await this.materializeAndSyncAssignmentProgress(institutionId, assignmentId);
    }

    return this.getAssignmentDetail(institutionId, assignmentId);
  }

  private async replaceAssignmentProblemsAndTargets(
    institutionId: string,
    assignmentId: string,
    problems: Array<{
      platform: string;
      external_problem_id: string;
      title: string;
      url?: string;
      difficulty: string;
      topic?: string | null;
      practice_problem_id?: string | null;
      catalog_problem_id?: string | null;
    }>,
    batchIds: string[],
    studentIds: string[]
  ) {
    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [
      this.db.prepare(`DELETE FROM assignment_problems WHERE assignment_id = ?`).bind(assignmentId),
      this.db.prepare(`DELETE FROM assignment_targets WHERE assignment_id = ?`).bind(assignmentId)
    ];

    problems.forEach((p, idx) => {
      stmts.push(
        this.db.prepare(
          `INSERT INTO assignment_problems (id, assignment_id, platform, external_problem_id, title, url, difficulty, topic, practice_problem_id, catalog_problem_id, order_index, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          `aprob_${crypto.randomUUID()}`,
          assignmentId,
          p.platform,
          p.external_problem_id,
          p.title,
          p.url || null,
          p.difficulty || 'Medium',
          p.topic || null,
          p.practice_problem_id || null,
          p.catalog_problem_id || null,
          idx,
          now
        )
      );
    });

    const uniqueBatches = Array.from(new Set(batchIds)).filter(Boolean);
    if (uniqueBatches.length > 0) {
      const ph = uniqueBatches.map(() => '?').join(',');
      const { results: validBatches } = await this.db.prepare(
        `SELECT id FROM batches WHERE institution_id = ? AND id IN (${ph})`
      ).bind(institutionId, ...uniqueBatches).all<{ id: string }>();

      for (const b of validBatches || []) {
        stmts.push(
          this.db.prepare(
            `INSERT INTO assignment_targets (id, assignment_id, target_type, batch_id, student_id, created_at)
             VALUES (?, ?, 'batch', ?, NULL, ?)`
          ).bind(`atgt_${crypto.randomUUID()}`, assignmentId, b.id, now)
        );
      }
    }

    const uniqueStudents = Array.from(new Set(studentIds)).filter(Boolean);
    if (uniqueStudents.length > 0) {
      const ph = uniqueStudents.map(() => '?').join(',');
      const { results: validStudents } = await this.db.prepare(
        `SELECT user_id FROM institution_members WHERE institution_id = ? AND role = 'student' AND status = 'active' AND user_id IN (${ph})`
      ).bind(institutionId, ...uniqueStudents).all<{ user_id: string }>();

      for (const s of validStudents || []) {
        stmts.push(
          this.db.prepare(
            `INSERT INTO assignment_targets (id, assignment_id, target_type, batch_id, student_id, created_at)
             VALUES (?, ?, 'student', NULL, ?, ?)`
          ).bind(`atgt_${crypto.randomUUID()}`, assignmentId, s.user_id, now)
        );
      }
    }

    await this.db.batch(stmts);
  }

  async updateAssignment(institutionId: string, assignmentId: string, payload: any) {
    const existing = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!existing) return { error: 'NOT_FOUND' };
    if (existing.status !== 'draft') {
      return { error: 'ONLY_DRAFT_EDITABLE' };
    }

    const now = new Date().toISOString();
    await this.db.prepare(
      `UPDATE assignments
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           instructions = COALESCE(?, instructions),
           platform = COALESCE(?, platform),
           difficulty = COALESCE(?, difficulty),
           is_mandatory = COALESCE(?, is_mandatory),
           start_date = COALESCE(?, start_date),
           due_date = COALESCE(?, due_date),
           updated_at = ?
       WHERE id = ? AND institution_id = ?`
    ).bind(
      payload.title?.trim() || null,
      payload.description !== undefined ? (payload.description?.trim() || null) : null,
      payload.instructions !== undefined ? (payload.instructions?.trim() || null) : null,
      payload.platform || null,
      payload.difficulty || null,
      typeof payload.is_mandatory === 'boolean' ? (payload.is_mandatory ? 1 : 0) : null,
      payload.start_date || null,
      payload.due_date || null,
      now,
      assignmentId,
      institutionId
    ).run();

    if (Array.isArray(payload.problems) || Array.isArray(payload.batch_ids) || Array.isArray(payload.student_ids)) {
      const currentProblems = payload.problems || (await this.db.prepare(`SELECT * FROM assignment_problems WHERE assignment_id = ? ORDER BY order_index`).bind(assignmentId).all<any>()).results || [];
      const currentTargets = (await this.db.prepare(`SELECT * FROM assignment_targets WHERE assignment_id = ?`).bind(assignmentId).all<any>()).results || [];
      const batchIds = payload.batch_ids ?? currentTargets.filter((t: any) => t.target_type === 'batch').map((t: any) => t.batch_id);
      const studentIds = payload.student_ids ?? currentTargets.filter((t: any) => t.target_type === 'student').map((t: any) => t.student_id);
      await this.replaceAssignmentProblemsAndTargets(institutionId, assignmentId, currentProblems, batchIds, studentIds);
    }

    return { assignment: await this.getAssignmentDetail(institutionId, assignmentId) };
  }

  async publishAssignment(institutionId: string, assignmentId: string) {
    const existing = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!existing) return null;
    if (existing.status === 'cancelled') return null;

    const now = new Date().toISOString();
    await this.db.prepare(
      `UPDATE assignments SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ? AND institution_id = ?`
    ).bind(now, now, assignmentId, institutionId).run();

    await this.materializeAndSyncAssignmentProgress(institutionId, assignmentId);
    return this.getAssignmentDetail(institutionId, assignmentId);
  }

  async extendAssignmentDeadline(institutionId: string, assignmentId: string, newDueDate: string) {
    const existing = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!existing) return null;

    const now = new Date().toISOString();
    await this.db.prepare(
      `UPDATE assignments SET due_date = ?, updated_at = ? WHERE id = ? AND institution_id = ?`
    ).bind(newDueDate, now, assignmentId, institutionId).run();

    await this.materializeAndSyncAssignmentProgress(institutionId, assignmentId);
    return this.getAssignmentDetail(institutionId, assignmentId);
  }

  async cancelAssignment(institutionId: string, assignmentId: string) {
    const existing = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!existing) return false;
    await this.db.prepare(
      `UPDATE assignments SET status = 'cancelled', updated_at = ? WHERE id = ? AND institution_id = ?`
    ).bind(new Date().toISOString(), assignmentId, institutionId).run();
    return true;
  }

  /**
   * Resolves all target students (from target batches + direct target students),
   * ensures assignment_progress rows exist, and verifies solved status strictly
   * against verified coding activity in `user_problems` and `user_practice_progress`.
   */
  async materializeAndSyncAssignmentProgress(institutionId: string, assignmentId: string) {
    const assignment = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!assignment) return null;

    const [{ results: targetStudents }, { results: problems }] = await Promise.all([
      this.db.prepare(
        `SELECT DISTINCT student_id FROM (
           SELECT bs.student_id
           FROM assignment_targets atgt
           JOIN batch_students bs ON bs.batch_id = atgt.batch_id AND bs.institution_id = ?
           WHERE atgt.assignment_id = ? AND atgt.target_type = 'batch'
           UNION
           SELECT atgt.student_id
           FROM assignment_targets atgt
           JOIN institution_members im ON im.user_id = atgt.student_id AND im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
           WHERE atgt.assignment_id = ? AND atgt.target_type = 'student'
         )`
      ).bind(institutionId, assignmentId, institutionId, assignmentId).all<{ student_id: string }>(),
      this.db.prepare(
        `SELECT id, platform, external_problem_id, title, practice_problem_id, catalog_problem_id
         FROM assignment_problems WHERE assignment_id = ? ORDER BY order_index ASC`
      ).bind(assignmentId).all<any>()
    ]);

    const students = (targetStudents || []).map(s => s.student_id);
    const problemList = problems || [];
    const totalProblems = problemList.length;
    if (students.length === 0) return { synced_students: 0 };

    // Fetch all verified solves for these students across user_problems and user_practice_progress
    const ph = students.map(() => '?').join(',');
    const [{ results: syncedSolves }, { results: practiceSolves }] = await Promise.all([
      this.db.prepare(
        `SELECT up.user_id, p.platform, p.external_problem_id, LOWER(COALESCE(p.slug, '')) as slug, LOWER(TRIM(COALESCE(p.title, ''))) as title
         FROM user_problems up
         JOIN problems p ON p.id = up.problem_id
         WHERE up.user_id IN (${ph})`
      ).bind(...students).all<any>(),
      this.db.prepare(
        `SELECT upp.user_id, pp.id as practice_problem_id, pp.platform, pp.external_problem_id, LOWER(COALESCE(pp.slug, '')) as slug, LOWER(TRIM(COALESCE(pp.title, ''))) as title
         FROM user_practice_progress upp
         JOIN practice_problems pp ON pp.id = upp.problem_id
         WHERE upp.user_id IN (${ph}) AND upp.status = 'solved'`
      ).bind(...students).all<any>()
    ]);

    const solvedByUser = new Map<string, Set<string>>();
    for (const row of syncedSolves || []) {
      if (!solvedByUser.has(row.user_id)) solvedByUser.set(row.user_id, new Set());
      const set = solvedByUser.get(row.user_id)!;
      set.add(`${row.platform}:${row.external_problem_id}`);
      if (row.slug) set.add(`${row.platform}:slug:${row.slug}`);
      if (row.title) set.add(`${row.platform}:title:${row.title}`);
    }
    for (const row of practiceSolves || []) {
      if (!solvedByUser.has(row.user_id)) solvedByUser.set(row.user_id, new Set());
      const set = solvedByUser.get(row.user_id)!;
      set.add(`pp:${row.practice_problem_id}`);
      set.add(`${row.platform}:${row.external_problem_id}`);
      if (row.slug) set.add(`${row.platform}:slug:${row.slug}`);
      if (row.title) set.add(`${row.platform}:title:${row.title}`);
    }

    const now = new Date().toISOString();
    const today = now.split('T')[0];
    const isPastDue = assignment.due_date < today;

    const upserts = students.map(studentId => {
      const userSolves = solvedByUser.get(studentId) || new Set<string>();
      const solvedIds: string[] = [];

      for (const ap of problemList) {
        const extLower = String(ap.external_problem_id || '').toLowerCase();
        const titleLower = String(ap.title || '').trim().toLowerCase();
        const matched =
          (ap.practice_problem_id && userSolves.has(`pp:${ap.practice_problem_id}`)) ||
          userSolves.has(`${ap.platform}:${ap.external_problem_id}`) ||
          (extLower && userSolves.has(`${ap.platform}:slug:${extLower}`)) ||
          (titleLower && userSolves.has(`${ap.platform}:title:${titleLower}`));
        if (matched) {
          solvedIds.push(ap.id);
        }
      }

      const solvedCount = solvedIds.length;
      let status: 'not_started' | 'in_progress' | 'completed' | 'overdue' = 'not_started';
      if (totalProblems > 0 && solvedCount >= totalProblems) {
        status = 'completed';
      } else if (isPastDue) {
        status = 'overdue';
      } else if (solvedCount > 0) {
        status = 'in_progress';
      }

      return this.db.prepare(
        `INSERT INTO assignment_progress (id, assignment_id, student_id, status, solved_problems_count, total_problems_count, solved_problem_ids, started_at, completed_at, last_verified_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(assignment_id, student_id) DO UPDATE SET
           status = excluded.status,
           solved_problems_count = excluded.solved_problems_count,
           total_problems_count = excluded.total_problems_count,
           solved_problem_ids = excluded.solved_problem_ids,
           started_at = COALESCE(assignment_progress.started_at, excluded.started_at),
           completed_at = CASE WHEN excluded.status = 'completed' THEN COALESCE(assignment_progress.completed_at, excluded.completed_at) ELSE NULL END,
           last_verified_at = excluded.last_verified_at,
           updated_at = excluded.updated_at`
      ).bind(
        `aprog_${crypto.randomUUID()}`,
        assignmentId,
        studentId,
        status,
        solvedCount,
        totalProblems,
        JSON.stringify(solvedIds),
        solvedCount > 0 ? now : null,
        status === 'completed' ? now : null,
        now,
        now
      );
    });

    await this.db.batch(upserts);
    return { synced_students: students.length };
  }

  async getAssignmentDetail(institutionId: string, assignmentId: string) {
    const assignment = await this.assertAssignmentInInstitution(institutionId, assignmentId);
    if (!assignment) return null;

    const [{ results: problems }, { results: targets }, { results: studentProgress }, { results: batchSummary }] = await Promise.all([
      this.db.prepare(
        `SELECT * FROM assignment_problems WHERE assignment_id = ? ORDER BY order_index ASC`
      ).bind(assignmentId).all<any>(),
      this.db.prepare(
        `SELECT atgt.*, b.name as batch_name, u.name as student_name, u.register_number
         FROM assignment_targets atgt
         LEFT JOIN batches b ON b.id = atgt.batch_id
         LEFT JOIN users u ON u.id = atgt.student_id
         WHERE atgt.assignment_id = ?`
      ).bind(assignmentId).all<any>(),
      this.db.prepare(
        `SELECT ap.*, u.name, u.username, u.register_number, u.department, u.academic_year, u.section
         FROM assignment_progress ap
         JOIN users u ON u.id = ap.student_id
         WHERE ap.assignment_id = ?
         ORDER BY
           CASE ap.status WHEN 'completed' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'not_started' THEN 3 ELSE 4 END,
           ap.solved_problems_count DESC, u.name ASC`
      ).bind(assignmentId).all<any>(),
      this.db.prepare(
        `SELECT b.id as batch_id, b.name as batch_name,
                COUNT(DISTINCT bs.student_id) as total_students,
                SUM(CASE WHEN ap.status = 'completed' THEN 1 ELSE 0 END) as completed_count,
                SUM(CASE WHEN ap.status = 'in_progress' THEN 1 ELSE 0 END) as in_progress_count,
                SUM(CASE WHEN ap.status = 'overdue' THEN 1 ELSE 0 END) as overdue_count,
                SUM(CASE WHEN ap.status = 'not_started' THEN 1 ELSE 0 END) as not_started_count
         FROM assignment_targets atgt
         JOIN batches b ON b.id = atgt.batch_id
         JOIN batch_students bs ON bs.batch_id = b.id
         LEFT JOIN assignment_progress ap ON ap.assignment_id = atgt.assignment_id AND ap.student_id = bs.student_id
         WHERE atgt.assignment_id = ? AND atgt.target_type = 'batch'
         GROUP BY b.id`
      ).bind(assignmentId).all<any>()
    ]);

    return {
      assignment,
      problems: problems || [],
      targets: targets || [],
      student_progress: studentProgress || [],
      batch_completion: batchSummary || []
    };
  }

  // =========================================================
  // 5. PERFORMANCE ANALYTICS
  // =========================================================
  async getAnalytics(
    institutionId: string,
    opts: { period?: string; startDate?: string; endDate?: string; batchId?: string; studentId?: string }
  ) {
    const { start, end } = this.resolveDateRange(opts.period, opts.startDate, opts.endDate);

    // Filter student scope
    let studentJoin = `JOIN institution_members im ON im.user_id = u.id AND im.institution_id = ? AND im.role = 'student' AND im.status = 'active'`;
    const scopeParams: any[] = [institutionId];

    if (opts.studentId) {
      const ok = await this.assertStudentInInstitution(institutionId, opts.studentId);
      if (!ok) return null;
      studentJoin += ` AND u.id = ?`;
      scopeParams.push(opts.studentId);
    } else if (opts.batchId) {
      const ok = await this.assertBatchInInstitution(institutionId, opts.batchId);
      if (!ok) return null;
      studentJoin += ` JOIN batch_students bs ON bs.student_id = u.id AND bs.batch_id = ?`;
      scopeParams.push(opts.batchId);
    }

    const [overviewRow, platformStats, activitySeries, batchComparison, difficultyDist] = await Promise.all([
      this.db.prepare(
        `WITH scoped_users AS (
           SELECT u.id FROM users u ${studentJoin}
         ),
         latest_snap AS (
           SELECT s.user_id, s.platform, s.total_solved, s.easy_solved, s.medium_solved, s.hard_solved,
                  ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s
           JOIN scoped_users su ON su.id = s.user_id
           JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
         ),
         per_student AS (
           SELECT user_id, SUM(total_solved) as solved FROM latest_snap WHERE rn = 1 GROUP BY user_id
         ),
         active_in_range AS (
           SELECT DISTINCT ar.user_id FROM activity_records ar
           JOIN scoped_users su ON su.id = ar.user_id
           WHERE ar.activity_date BETWEEN ? AND ? AND (ar.problems_solved > 0 OR ar.submissions > 0)
         )
         SELECT
           (SELECT COUNT(*) FROM scoped_users) as total_students,
           (SELECT COUNT(*) FROM active_in_range) as active_students,
           COALESCE(SUM(ps.solved), 0) as total_problems_solved,
           COALESCE(ROUND(AVG(COALESCE(ps.solved, 0)), 1), 0) as avg_problems_per_student
         FROM scoped_users su
         LEFT JOIN per_student ps ON ps.user_id = su.id`
      ).bind(...scopeParams, start, end).first<any>(),
      this.db.prepare(
        `WITH scoped_users AS (
           SELECT u.id FROM users u ${studentJoin}
         ),
         latest_snap AS (
           SELECT s.user_id, s.platform, s.total_solved, s.rating,
                  ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s
           JOIN scoped_users su ON su.id = s.user_id
           JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
         )
         SELECT platform,
                COUNT(DISTINCT user_id) as connected_students,
                COALESCE(SUM(total_solved), 0) as total_solved,
                ROUND(AVG(rating), 0) as avg_rating
         FROM latest_snap
         WHERE rn = 1
         GROUP BY platform
         ORDER BY total_solved DESC`
      ).bind(...scopeParams).all<any>(),
      this.db.prepare(
        `WITH scoped_users AS (
           SELECT u.id FROM users u ${studentJoin}
         )
         SELECT ar.activity_date as date,
                SUM(ar.problems_solved) as problems_solved,
                SUM(ar.submissions) as submissions,
                COUNT(DISTINCT ar.user_id) as active_students
         FROM activity_records ar
         JOIN scoped_users su ON su.id = ar.user_id
         WHERE ar.activity_date BETWEEN ? AND ?
         GROUP BY ar.activity_date
         ORDER BY ar.activity_date ASC`
      ).bind(...scopeParams, start, end).all<any>(),
      this.db.prepare(
        `WITH active_range AS (
           SELECT DISTINCT user_id FROM activity_records WHERE activity_date BETWEEN ? AND ? AND (problems_solved > 0 OR submissions > 0)
         ),
         student_asgn AS (
           SELECT bs.batch_id,
                  bs.student_id,
                  COALESCE(SUM(ap.total_problems_count), 0) as assigned_count,
                  COALESCE(SUM(ap.solved_problems_count), 0) as completed_count
           FROM batch_students bs
           LEFT JOIN assignment_progress ap ON ap.student_id = bs.student_id
           LEFT JOIN assignments a ON a.id = ap.assignment_id AND a.institution_id = ? AND a.status = 'published'
           WHERE bs.institution_id = ?
           GROUP BY bs.batch_id, bs.student_id
         ),
         batch_unique_probs AS (
           SELECT b.id as batch_id, COUNT(DISTINCT aprobs.id) as unique_assigned_problems
           FROM batches b
           LEFT JOIN assignment_targets atgt ON atgt.batch_id = b.id AND atgt.target_type = 'batch'
           LEFT JOIN assignments a ON a.id = atgt.assignment_id AND a.institution_id = ? AND a.status = 'published'
           LEFT JOIN assignment_problems aprobs ON aprobs.assignment_id = a.id
           WHERE b.institution_id = ?
           GROUP BY b.id
         )
         SELECT b.id, b.name, b.department, b.academic_year,
                COUNT(DISTINCT bs.student_id) as student_count,
                COUNT(DISTINCT CASE WHEN ar.user_id IS NOT NULL THEN bs.student_id END) as active_students,
                COALESCE(bup.unique_assigned_problems, 0) as assigned_problems_count,
                COALESCE(SUM(sa.completed_count), 0) as completed_problems_count,
                COALESCE(SUM(CASE WHEN sa.assigned_count > sa.completed_count THEN sa.assigned_count - sa.completed_count ELSE 0 END), 0) as pending_problems_count,
                COALESCE(ROUND(AVG(
                  CASE WHEN sa.assigned_count > 0 THEN (sa.completed_count * 100.0 / sa.assigned_count) ELSE 0 END
                ), 1), 0) as avg_completion_pct
         FROM batches b
         LEFT JOIN batch_students bs ON bs.batch_id = b.id
         LEFT JOIN student_asgn sa ON sa.batch_id = b.id AND sa.student_id = bs.student_id
         LEFT JOIN batch_unique_probs bup ON bup.batch_id = b.id
         LEFT JOIN active_range ar ON ar.user_id = bs.student_id
         WHERE b.institution_id = ? AND b.status = 'active'
         GROUP BY b.id
         ORDER BY avg_completion_pct DESC, completed_problems_count DESC`
      ).bind(start, end, institutionId, institutionId, institutionId, institutionId, institutionId).all<any>(),
      this.db.prepare(
        `WITH scoped_users AS (
           SELECT u.id FROM users u ${studentJoin}
         ),
         latest_snap AS (
           SELECT s.user_id, s.platform, s.easy_solved, s.medium_solved, s.hard_solved,
                  ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
           FROM stat_snapshots s
           JOIN scoped_users su ON su.id = s.user_id
           JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
         )
         SELECT COALESCE(SUM(easy_solved), 0) as easy,
                COALESCE(SUM(medium_solved), 0) as medium,
                COALESCE(SUM(hard_solved), 0) as hard
         FROM latest_snap WHERE rn = 1`
      ).bind(...scopeParams).first<any>()
    ]);

    return {
      date_range: { start, end },
      overview: overviewRow || { total_students: 0, active_students: 0, total_problems_solved: 0, avg_problems_per_student: 0 },
      difficulty: difficultyDist || { easy: 0, medium: 0, hard: 0 },
      platform_stats: platformStats.results || [],
      activity_series: activitySeries.results || [],
      batch_comparison: batchComparison.results || []
    };
  }

  // =========================================================
  // 6. LEADERBOARD (Strictly Institution-Scoped)
  // =========================================================
  async getLeaderboard(
    institutionId: string,
    opts: { scope?: 'overall' | 'department' | 'batch' | 'weekly' | 'monthly' | 'assignment'; department?: string; batchId?: string; assignmentId?: string; limit?: number }
  ) {
    const scope = opts.scope || 'overall';
    const limit = Math.min(100, Math.max(1, opts.limit || 50));
    const sevenDaysAgo = this.dateDaysAgo(6);
    const thirtyDaysAgo = this.dateDaysAgo(29);

    const where: string[] = [`im.institution_id = ?`, `im.role = 'student'`, `im.status = 'active'`];
    const params: any[] = [institutionId, sevenDaysAgo, thirtyDaysAgo, institutionId];

    if (scope === 'department' && opts.department) {
      where.push(`LOWER(COALESCE(u.department, '')) = LOWER(?)`);
      params.push(opts.department);
    }
    if (scope === 'batch' && opts.batchId) {
      where.push(`EXISTS (SELECT 1 FROM batch_students bs WHERE bs.student_id = u.id AND bs.batch_id = ? AND bs.institution_id = ?)`);
      params.push(opts.batchId, institutionId);
    }

    if (scope === 'assignment' && opts.assignmentId) {
      const ok = await this.assertAssignmentInInstitution(institutionId, opts.assignmentId);
      if (!ok) return { formula: 'Assignment completion % and verified problems solved', entries: [] };
      const { results } = await this.db.prepare(
        `SELECT u.id, u.name, u.username, u.register_number, u.department, u.academic_year, u.section,
                ap.solved_problems_count, ap.total_problems_count, ap.status, ap.completed_at,
                CASE WHEN ap.total_problems_count > 0 THEN ROUND((ap.solved_problems_count * 100.0) / ap.total_problems_count, 1) ELSE 0 END as score
         FROM assignment_progress ap
         JOIN users u ON u.id = ap.student_id
         JOIN institution_members im ON im.user_id = u.id AND im.institution_id = ? AND im.status = 'active'
         WHERE ap.assignment_id = ?
         ORDER BY score DESC, ap.solved_problems_count DESC, ap.completed_at ASC
         LIMIT ?`
      ).bind(institutionId, opts.assignmentId, limit).all<any>();

      return {
        scope,
        formula: 'Ranked by Assignment Completion %, then Verified Problems Solved, then earliest completion timestamp.',
        entries: (results || []).map((r, i) => ({ rank: i + 1, ...r }))
      };
    }

    const orderCol =
      scope === 'weekly'
        ? 'weekly_solved DESC, total_solved DESC'
        : scope === 'monthly'
        ? 'monthly_solved DESC, total_solved DESC'
        : 'score DESC, total_solved DESC';

    const { results } = await this.db.prepare(
      `WITH latest_snap AS (
         SELECT s.user_id, s.platform, s.total_solved, s.easy_solved, s.medium_solved, s.hard_solved, s.current_streak,
                ROW_NUMBER() OVER (PARTITION BY s.user_id, s.platform ORDER BY s.recorded_at DESC) as rn
         FROM stat_snapshots s
         JOIN institution_members im2 ON im2.user_id = s.user_id AND im2.institution_id = ? AND im2.role = 'student' AND im2.status = 'active'
         JOIN platform_accounts pa ON pa.user_id = s.user_id AND pa.platform = s.platform AND pa.connection_status = 'connected'
       ),
       snap_agg AS (
         SELECT user_id,
                SUM(total_solved) as total_solved,
                SUM(easy_solved) as easy_solved,
                SUM(medium_solved) as medium_solved,
                SUM(hard_solved) as hard_solved,
                MAX(current_streak) as current_streak
         FROM latest_snap WHERE rn = 1 GROUP BY user_id
       ),
       period_act AS (
         SELECT user_id,
                SUM(CASE WHEN activity_date >= ? THEN problems_solved ELSE 0 END) as weekly_solved,
                SUM(CASE WHEN activity_date >= ? THEN problems_solved ELSE 0 END) as monthly_solved
         FROM activity_records
         GROUP BY user_id
       )
       SELECT u.id, u.name, u.username, u.register_number, u.department, u.academic_year, u.section,
              COALESCE(sa.total_solved, 0) as total_solved,
              COALESCE(sa.current_streak, 0) as current_streak,
              COALESCE(pa.weekly_solved, 0) as weekly_solved,
              COALESCE(pa.monthly_solved, 0) as monthly_solved,
              ROUND((COALESCE(sa.easy_solved, 0) * 1 + COALESCE(sa.medium_solved, 0) * 2 + COALESCE(sa.hard_solved, 0) * 3 + COALESCE(sa.current_streak, 0) * 2), 1) as score
       FROM institution_members im
       JOIN users u ON u.id = im.user_id
       LEFT JOIN snap_agg sa ON sa.user_id = u.id
       LEFT JOIN period_act pa ON pa.user_id = u.id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderCol}
       LIMIT ?`
    ).bind(...params, limit).all<any>();

    return {
      scope,
      formula:
        scope === 'weekly'
          ? 'Ranked by verified problems solved in the last 7 days.'
          : scope === 'monthly'
          ? 'Ranked by verified problems solved in the last 30 days.'
          : 'Score = (Easy × 1) + (Medium × 2) + (Hard × 3) + (Current Streak × 2)',
      entries: (results || []).map((r, i) => ({ rank: i + 1, ...r }))
    };
  }

  // =========================================================
  // 7. REPORTS (CSV-ready)
  // =========================================================
  async generateReport(
    institutionId: string,
    params: { type: 'student' | 'batch' | 'assignment' | 'monthly' | 'institution'; studentId?: string; batchId?: string; assignmentId?: string; month?: string }
  ) {
    let headers: string[] = [];
    let rows: any[][] = [];
    let title = 'CodePulse Institutional Report';

    if (params.type === 'institution') {
      title = 'Institution Performance Report';
      const data = await this.listStudents(institutionId, { page: 1, limit: 500 });
      headers = ['Register Number', 'Name', 'Department', 'Year', 'Section', 'Platforms', 'Total Solved', 'Easy', 'Medium', 'Hard', 'Streak', 'Last Active'];
      rows = data.students.map((s: any) => [
        s.register_number || '',
        s.name,
        s.department || '',
        s.academic_year || '',
        s.section || '',
        (s.connected_platforms || []).join('; '),
        s.total_solved,
        s.easy_solved,
        s.medium_solved,
        s.hard_solved,
        s.current_streak,
        s.last_activity_date || 'Inactive'
      ]);
    } else if (params.type === 'batch' && params.batchId) {
      const detail = await this.getBatchDetail(institutionId, params.batchId);
      if (!detail) return null;
      title = `Batch Assignment Performance Report - ${detail.batch.name}`;
      headers = ['Register Number', 'Name', 'Department', 'Year', 'Section', 'Assigned Problems', 'Completed Problems', 'Pending Problems', 'Completion %', 'Status'];
      rows = detail.students.map((s: any) => [
        s.register_number || '',
        s.name,
        s.department || '',
        s.academic_year || '',
        s.section || '',
        s.assigned_problems_count,
        s.completed_problems_count,
        s.pending_problems_count,
        `${s.completion_pct}%`,
        s.is_active ? 'Active' : 'Inactive'
      ]);
    } else if (params.type === 'assignment' && params.assignmentId) {
      const detail = await this.getAssignmentDetail(institutionId, params.assignmentId);
      if (!detail) return null;
      title = `Assignment Completion Report - ${detail.assignment.title}`;
      headers = ['Register Number', 'Name', 'Department', 'Year', 'Status', 'Solved Problems', 'Total Problems', 'Completed At'];
      rows = detail.student_progress.map((sp: any) => [
        sp.register_number || '',
        sp.name,
        sp.department || '',
        sp.academic_year || '',
        sp.status,
        sp.solved_problems_count,
        sp.total_problems_count,
        sp.completed_at || ''
      ]);
    } else if (params.type === 'student' && params.studentId) {
      const detail = await this.getStudentDetail(institutionId, params.studentId);
      if (!detail) return null;
      title = `Student Performance Report - ${detail.student.name}`;
      headers = ['Platform', 'Username', 'Total Solved', 'Easy', 'Medium', 'Hard', 'Rating', 'Streak', 'Contests'];
      rows = detail.platforms.map((p: any) => [
        p.platform,
        p.username,
        p.total_solved || 0,
        p.easy_solved || 0,
        p.medium_solved || 0,
        p.hard_solved || 0,
        p.rating ?? '',
        p.current_streak || 0,
        p.contest_count || 0
      ]);
    } else {
      // monthly coding activity report
      title = 'Monthly Coding Activity Report';
      const thirtyDaysAgo = this.dateDaysAgo(29);
      const { results } = await this.db.prepare(
        `SELECT u.register_number, u.name, u.department, u.academic_year,
                COALESCE(SUM(ar.problems_solved), 0) as problems_solved_30d,
                COALESCE(SUM(ar.submissions), 0) as submissions_30d,
                COUNT(DISTINCT CASE WHEN ar.problems_solved > 0 THEN ar.activity_date END) as active_days_30d
         FROM institution_members im
         JOIN users u ON u.id = im.user_id
         LEFT JOIN activity_records ar ON ar.user_id = u.id AND ar.activity_date >= ?
         WHERE im.institution_id = ? AND im.role = 'student' AND im.status = 'active'
         GROUP BY u.id
         ORDER BY problems_solved_30d DESC`
      ).bind(thirtyDaysAgo, institutionId).all<any>();
      headers = ['Register Number', 'Name', 'Department', 'Year', 'Problems Solved (30d)', 'Submissions (30d)', 'Active Days (30d)'];
      rows = (results || []).map(r => [
        r.register_number || '',
        r.name,
        r.department || '',
        r.academic_year || '',
        r.problems_solved_30d,
        r.submissions_30d,
        r.active_days_30d
      ]);
    }

    const escapeCsv = (val: any) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.map(escapeCsv).join(','), ...rows.map(r => r.map(escapeCsv).join(','))].join('\n');

    return { title, headers, rows, csv };
  }

  // =========================================================
  // 8. PROFESSOR PROFILE / SETTINGS
  // =========================================================
  async getSettings(institutionId: string, userId: string) {
    const [user, profProfile, institution] = await Promise.all([
      this.db.prepare(`SELECT id, name, email, username, headline, image FROM users WHERE id = ?`).bind(userId).first<any>(),
      this.db.prepare(`SELECT * FROM professor_profiles WHERE user_id = ? AND institution_id = ?`).bind(userId, institutionId).first<any>(),
      this.db.prepare(`SELECT id, name, code, domain, city, state, country FROM institutions WHERE id = ?`).bind(institutionId).first<any>()
    ]);
    return { user, professor_profile: profProfile, institution };
  }

  async updateSettings(
    institutionId: string,
    userId: string,
    payload: { name?: string; employee_id?: string; department?: string; designation?: string; phone?: string; bio?: string }
  ) {
    const now = new Date().toISOString();
    if (payload.name?.trim()) {
      await this.db.prepare(`UPDATE users SET name = ?, updated_at = ? WHERE id = ?`).bind(payload.name.trim(), now, userId).run();
      await this.db.prepare(`UPDATE "user" SET name = ?, updatedAt = ? WHERE id = ?`).bind(payload.name.trim(), now, userId).run().catch(() => {});
    }
    await this.db.prepare(
      `INSERT INTO professor_profiles (id, user_id, institution_id, employee_id, department, designation, phone, bio, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         employee_id = COALESCE(excluded.employee_id, professor_profiles.employee_id),
         department = COALESCE(excluded.department, professor_profiles.department),
         designation = COALESCE(excluded.designation, professor_profiles.designation),
         phone = COALESCE(excluded.phone, professor_profiles.phone),
         bio = COALESCE(excluded.bio, professor_profiles.bio),
         updated_at = excluded.updated_at`
    ).bind(
      `prof_${crypto.randomUUID()}`,
      userId,
      institutionId,
      payload.employee_id?.trim() || null,
      payload.department?.trim() || null,
      payload.designation?.trim() || null,
      payload.phone?.trim() || null,
      payload.bio?.trim() || null,
      now,
      now
    ).run();

    return this.getSettings(institutionId, userId);
  }
}
