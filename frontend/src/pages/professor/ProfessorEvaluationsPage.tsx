import React, { useEffect, useState, useCallback } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorEvaluationsPage: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.phase6.listEvaluations(statusFilter || undefined);
      setRows(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load evaluations.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleManual = async (row: any, status: 'MANUALLY_VERIFIED' | 'REJECTED') => {
    try {
      await api.phase6.recordManualEvaluation({
        assignment_id: row.assignment_id,
        assignment_problem_id: row.assignment_problem_id,
        student_id: row.student_id,
        status,
        marks_awarded: status === 'MANUALLY_VERIFIED' ? Number(row.max_marks || 10) : 0,
        feedback: status === 'MANUALLY_VERIFIED' ? 'Verified via manual review.' : 'Insufficient evidence.'
      });
      await load();
    } catch (err: any) {
      setError(err?.message || 'Manual evaluation failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-[var(--accent)]" />
          <h1 className="text-lg font-bold text-[var(--text)]">Assignment Evaluations</h1>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
        >
          <option value="">All Statuses</option>
          <option value="MANUAL_REVIEW_REQUIRED">Manual Review Required</option>
          <option value="AUTO_VERIFIED">Auto Verified</option>
          <option value="MANUALLY_VERIFIED">Manually Verified</option>
          <option value="OVERDUE">Overdue</option>
          <option value="PENDING_EVIDENCE">Pending Evidence</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      {loading ? (
        <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading evaluations...</div>
      ) : rows.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)]">
          No evaluation records match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto glass-card rounded-2xl border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] text-[var(--muted)] font-mono uppercase">
              <tr>
                <th className="p-3">Student</th>
                <th className="p-3">Assignment / Problem</th>
                <th className="p-3">Platform</th>
                <th className="p-3">Status</th>
                <th className="p-3">Method</th>
                <th className="p-3">Marks</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-medium text-[var(--text)]">{r.student_name || r.student_username}</td>
                  <td className="p-3">
                    <div className="font-medium text-[var(--text)]">{r.assignment_title}</div>
                    <div className="text-[11px] text-[var(--muted)]">{r.problem_title} ({r.canonical_problem_id || '—'})</div>
                  </td>
                  <td className="p-3 capitalize font-mono">{r.platform}</td>
                  <td className="p-3 font-mono text-[var(--accent)]">{r.status}</td>
                  <td className="p-3 font-mono uppercase">{r.evaluation_method}</td>
                  <td className="p-3 font-mono">{r.marks_awarded} / {r.max_marks}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleManual(r, 'MANUALLY_VERIFIED')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 text-emerald-400 text-[11px]"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleManual(r, 'REJECTED')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 text-rose-400 text-[11px]"
                      >
                        <XCircle className="w-3 h-3" />
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
