import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { layeredCache } from '../cache/layered-cache.js';

export type PlatformEvidenceCapability =
  | 'AUTOMATIC_EVALUATION_SUPPORTED'
  | 'AUTOMATIC_EVALUATION_LIMITED'
  | 'MANUAL_EVALUATION_REQUIRED'
  | 'UNVERIFIED';

export const PLATFORM_EVIDENCE_CAPABILITY_MATRIX: Record<string, PlatformEvidenceCapability> = {
  codeforces: 'AUTOMATIC_EVALUATION_SUPPORTED',
  atcoder: 'AUTOMATIC_EVALUATION_SUPPORTED',
  leetcode: 'AUTOMATIC_EVALUATION_LIMITED',
  codechef: 'MANUAL_EVALUATION_REQUIRED',
  geeksforgeeks: 'MANUAL_EVALUATION_REQUIRED',
  github: 'MANUAL_EVALUATION_REQUIRED'
};

export function makeEntityId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * Prevents CSV formula injection (Excel/Sheets evaluating leading =, +, -, @, \t, \r)
 * and safely escapes double quotes.
 */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Rejects javascript:, data:, file:, ftp:, and credential-bearing URLs.
 */
export function validateSafeResourceUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { ok: false, error: 'Resource URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// resource URLs are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials are not permitted in resource URLs.' };
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Normalizes a coding platform problem identifier or URL into a canonical stable ID.
 * Never relies exclusively on display titles.
 */
export function normalizeCanonicalProblemId(platform: string, input: string): string | null {
  const p = String(platform || '').trim().toLowerCase();
  const raw = String(input || '').trim();
  if (!raw) return null;

  if (p === 'codeforces') {
    const urlMatch = raw.match(/codeforces\.com\/(?:problemset\/problem|contest)\/(\d+)\/(?:problem\/)?([A-Za-z]\d?)/i);
    if (urlMatch) return `${urlMatch[1]}${urlMatch[2].toUpperCase()}`;
    const idMatch = raw.match(/^(\d+)[_-]?([A-Za-z]\d?)$/);
    if (idMatch) return `${idMatch[1]}${idMatch[2].toUpperCase()}`;
    return raw.toUpperCase();
  }

  if (p === 'leetcode') {
    const urlMatch = raw.match(/leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/i);
    if (urlMatch) return urlMatch[1].toLowerCase();
    return raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || null;
  }

  if (p === 'atcoder') {
    const urlMatch = raw.match(/atcoder\.jp\/contests\/[^/]+\/tasks\/([a-z0-9_]+)/i);
    if (urlMatch) return urlMatch[1].toLowerCase();
    return raw.toLowerCase().replace(/[^a-z0-9_]+/g, '') || null;
  }

  if (p === 'codechef') {
    const urlMatch = raw.match(/codechef\.com\/(?:problems|submit|[^/]+\/problems)\/([A-Za-z0-9_]+)/i);
    if (urlMatch) return urlMatch[1].toUpperCase();
    return raw.toUpperCase().replace(/[^A-Z0-9_]+/g, '') || null;
  }

  if (p === 'geeksforgeeks') {
    const urlMatch = raw.match(/geeksforgeeks\.org\/problems\/([a-z0-9-]+)/i);
    if (urlMatch) return urlMatch[1].toLowerCase();
    return raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || null;
  }

  return null;
}

export type EvaluationStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PENDING_EVIDENCE'
  | 'AUTO_VERIFIED'
  | 'MANUAL_REVIEW_REQUIRED'
  | 'MANUALLY_VERIFIED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'OVERDUE';

export interface EvaluateResult {
  evaluated: number;
  autoVerified: number;
  overdue: number;
  manualReviewRequired: number;
  pendingEvidence: number;
}

/**
 * Deterministic evidence-based assignment evaluator (D-07).
 * Consumes ONLY stored submission_evidence — never aggregate solved counts and never triggers external sync.
 */
export async function evaluateAssignmentFromEvidence(
  assignmentId: string,
  institutionId: string
): Promise<EvaluateResult> {
  const stats: EvaluateResult = {
    evaluated: 0,
    autoVerified: 0,
    overdue: 0,
    manualReviewRequired: 0,
    pendingEvidence: 0
  };

  await postgresAdapter.withTransaction(async (client) => {
    const asgnRes = await client.query<{
      id: string;
      institution_id: string;
      course_id: string | null;
      start_at: string | null;
      due_date: string | null;
      max_marks: number;
      policy_version: number;
    }>(
      `SELECT id, institution_id, course_id, start_at, due_date, COALESCE(max_marks, 100) AS max_marks, COALESCE(policy_version, 1) AS policy_version
       FROM assignments WHERE id = $1 AND institution_id = $2`,
      [assignmentId, institutionId]
    );
    const asgn = asgnRes.rows[0];
    if (!asgn) throw new Error('ASSIGNMENT_NOT_FOUND');

    const probRes = await client.query<{
      id: string;
      platform: string;
      canonical_problem_id: string | null;
      url: string | null;
      title: string;
      marks: number;
      evidence_supported: boolean;
    }>(
      `SELECT id, platform, canonical_problem_id, url, title, COALESCE(marks, 0) AS marks, COALESCE(evidence_supported, true) AS evidence_supported
       FROM assignment_problems WHERE assignment_id = $1`,
      [assignmentId]
    );
    if (probRes.rows.length === 0) return;

    const studentRes = asgn.course_id
      ? await client.query<{ student_id: string }>(
          `SELECT DISTINCT ce.student_id
           FROM course_enrollments ce
           JOIN institution_members im ON im.user_id = ce.student_id AND im.institution_id = $2 AND im.status = 'active'
           WHERE ce.course_id = $1 AND ce.status = 'active'`,
          [asgn.course_id, institutionId]
        )
      : await client.query<{ student_id: string }>(
          `SELECT user_id AS student_id FROM institution_members WHERE institution_id = $1 AND role = 'student' AND status = 'active'`,
          [institutionId]
        );

    const startMs = asgn.start_at ? new Date(asgn.start_at).getTime() : null;
    const dueMs = asgn.due_date ? new Date(asgn.due_date).getTime() : null;
    const defaultPerProbMarks = probRes.rows.length > 0 ? Math.floor(asgn.max_marks / probRes.rows.length) : 0;

    for (const s of studentRes.rows) {
      for (const prob of probRes.rows) {
        const existingRes = await client.query<{ id: string; status: string; evaluation_method: string }>(
          `SELECT id, status, evaluation_method FROM assignment_evaluations WHERE assignment_problem_id = $1 AND student_id = $2`,
          [prob.id, s.student_id]
        );
        const existing = existingRes.rows[0];
        // Never silently overwrite an authorized manual evaluation decision
        if (existing && existing.evaluation_method === 'manual' && (existing.status === 'MANUALLY_VERIFIED' || existing.status === 'REJECTED')) {
          continue;
        }

        const plat = String(prob.platform).toLowerCase();
        const canonicalId =
          prob.canonical_problem_id ||
          normalizeCanonicalProblemId(plat, prob.url || '') ||
          normalizeCanonicalProblemId(plat, prob.title);
        const maxMarks = prob.marks > 0 ? prob.marks : defaultPerProbMarks;
        const cap = PLATFORM_EVIDENCE_CAPABILITY_MATRIX[plat] || 'MANUAL_EVALUATION_REQUIRED';

        let nextStatus: EvaluationStatus = 'PENDING_EVIDENCE';
        let evidenceId: string | null = null;
        let submittedAt: string | null = null;
        let marksAwarded = 0;

        if (!prob.evidence_supported || cap === 'MANUAL_EVALUATION_REQUIRED' || !canonicalId) {
          nextStatus = 'MANUAL_REVIEW_REQUIRED';
          stats.manualReviewRequired++;
        } else {
          // Require verified platform ownership + matching platform + canonical problem ID + AC verdict
          const evRes = await client.query<{ id: string; submitted_at: string | null }>(
            `SELECT se.id, se.submitted_at
             FROM submission_evidence se
             JOIN platform_accounts pa ON pa.id = se.platform_account_id
             WHERE se.user_id = $1
               AND se.platform = $2
               AND se.canonical_problem_id = $3
               AND UPPER(se.submission_verdict) IN ('AC', 'ACCEPTED', 'OK')
               AND pa.user_id = $1
               AND pa.is_verified = 1
               AND pa.connection_status = 'connected'
             ORDER BY se.submitted_at ASC NULLS LAST
             LIMIT 1`,
            [s.student_id, plat, canonicalId]
          );
          const ev = evRes.rows[0];
          if (!ev) {
            nextStatus = 'PENDING_EVIDENCE';
            stats.pendingEvidence++;
          } else {
            evidenceId = ev.id;
            submittedAt = ev.submitted_at;
            if (!ev.submitted_at) {
              // Do not invent timestamps; require manual review
              nextStatus = 'MANUAL_REVIEW_REQUIRED';
              stats.manualReviewRequired++;
            } else {
              const subMs = new Date(ev.submitted_at).getTime();
              if (startMs !== null && subMs < startMs) {
                nextStatus = 'PENDING_EVIDENCE';
                stats.pendingEvidence++;
              } else if (dueMs !== null && subMs > dueMs) {
                nextStatus = 'OVERDUE';
                marksAwarded = 0;
                stats.overdue++;
              } else {
                nextStatus = 'AUTO_VERIFIED';
                marksAwarded = maxMarks;
                stats.autoVerified++;
              }
            }
          }
        }

        await client.query(
          `INSERT INTO assignment_evaluations (
             id, assignment_id, assignment_problem_id, student_id, institution_id, status,
             evaluation_method, evidence_id, marks_awarded, max_marks, policy_version, submitted_at, evaluated_at, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, 'auto', $7, $8, $9, $10, $11, NOW(), NOW())
           ON CONFLICT (assignment_problem_id, student_id) DO UPDATE SET
             status = EXCLUDED.status,
             evaluation_method = 'auto',
             evidence_id = EXCLUDED.evidence_id,
             marks_awarded = EXCLUDED.marks_awarded,
             max_marks = EXCLUDED.max_marks,
             policy_version = EXCLUDED.policy_version,
             submitted_at = EXCLUDED.submitted_at,
             evaluated_at = NOW(),
             updated_at = NOW()`,
          [
            makeEntityId('eval'),
            assignmentId,
            prob.id,
            s.student_id,
            institutionId,
            nextStatus,
            evidenceId,
            marksAwarded,
            maxMarks,
            asgn.policy_version,
            submittedAt
          ]
        );
        stats.evaluated++;
      }
    }

    await layeredCache.bumpScopeVersion(`institution:${institutionId}`, client);
  });

  return stats;
}

export async function recordManualEvaluation(params: {
  assignmentId: string;
  assignmentProblemId: string;
  studentId: string;
  institutionId: string;
  evaluatorUserId: string;
  status: 'MANUALLY_VERIFIED' | 'REJECTED' | 'MANUAL_REVIEW_REQUIRED';
  marksAwarded: number;
  feedback?: string | null;
  reason?: string | null;
}): Promise<any> {
  return postgresAdapter.withTransaction(async (client: PoolClient) => {
    const probRes = await client.query<{ id: string; assignment_id: string; marks: number }>(
      `SELECT ap.id, ap.assignment_id, COALESCE(ap.marks, 0) AS marks, COALESCE(a.max_marks, 100) AS asgn_max
       FROM assignment_problems ap
       JOIN assignments a ON a.id = ap.assignment_id
       WHERE ap.id = $1 AND ap.assignment_id = $2 AND a.institution_id = $3`,
      [params.assignmentProblemId, params.assignmentId, params.institutionId]
    );
    const prob = probRes.rows[0] as any;
    if (!prob) {
      throw new Error('ASSIGNMENT_PROBLEM_NOT_FOUND');
    }
    const maxMarks = prob.marks > 0 ? Number(prob.marks) : Number(prob.asgn_max || 100);
    const awarded = Number(params.marksAwarded);
    if (!Number.isFinite(awarded) || awarded < 0 || awarded > maxMarks) {
      throw new Error(`INVALID_MARKS: Marks must be between 0 and ${maxMarks}.`);
    }

    const memRes = await client.query(
      `SELECT id FROM institution_members WHERE institution_id = $1 AND user_id = $2 AND status = 'active'`,
      [params.institutionId, params.studentId]
    );
    if ((memRes.rowCount ?? 0) === 0) {
      throw new Error('STUDENT_NOT_IN_INSTITUTION');
    }

    const prevRes = await client.query<{ id: string; status: string; marks_awarded: number }>(
      `SELECT id, status, marks_awarded FROM assignment_evaluations WHERE assignment_problem_id = $1 AND student_id = $2`,
      [params.assignmentProblemId, params.studentId]
    );
    const prev = prevRes.rows[0];

    const evalRes = await client.query(
      `INSERT INTO assignment_evaluations (
         id, assignment_id, assignment_problem_id, student_id, institution_id, status,
         evaluation_method, marks_awarded, max_marks, feedback, evaluated_by, evaluated_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'manual', $7, $8, $9, $10, NOW(), NOW())
       ON CONFLICT (assignment_problem_id, student_id) DO UPDATE SET
         status = EXCLUDED.status,
         evaluation_method = 'manual',
         marks_awarded = EXCLUDED.marks_awarded,
         max_marks = EXCLUDED.max_marks,
         feedback = EXCLUDED.feedback,
         evaluated_by = EXCLUDED.evaluated_by,
         evaluated_at = NOW(),
         updated_at = NOW()
       RETURNING *`,
      [
        makeEntityId('eval'),
        params.assignmentId,
        params.assignmentProblemId,
        params.studentId,
        params.institutionId,
        params.status,
        awarded,
        maxMarks,
        params.feedback ?? null,
        params.evaluatorUserId
      ]
    );
    const saved = evalRes.rows[0];

    await client.query(
      `INSERT INTO assignment_evaluation_audit (
         id, evaluation_id, assignment_id, student_id, institution_id, actor_user_id,
         previous_status, new_status, previous_marks, new_marks, reason, evaluation_method, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'manual', NOW())`,
      [
        makeEntityId('eaud'),
        saved.id,
        params.assignmentId,
        params.studentId,
        params.institutionId,
        params.evaluatorUserId,
        prev?.status ?? null,
        params.status,
        prev ? Number(prev.marks_awarded) : null,
        awarded,
        params.reason ?? params.feedback ?? null
      ]
    );

    await layeredCache.bumpScopeVersion(`institution:${params.institutionId}`, client);
    await layeredCache.bumpScopeVersion(`student:${params.studentId}`, client);
    return saved;
  });
}
