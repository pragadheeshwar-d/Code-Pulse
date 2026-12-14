import React, { useEffect, useState, useCallback } from 'react';
import { ClipboardList, CheckCircle2, Clock, AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

export const StudentAssignmentsPage: React.FC = () => {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getStudentAssignments();
      setAssignments(data || []);
    } catch (err) {
      console.error('Failed to load assignments:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleVerify = async (id: string) => {
    setVerifyingId(id);
    try {
      await api.verifyStudentAssignment(id);
      await loadAssignments();
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[var(--accent)]" />
            Assigned Coding Challenges
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            Complete problems assigned by your institution&apos;s Professors. Progress is verified from your synced platform solves.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-[var(--muted)]">Loading your assignments...</div>
      ) : assignments.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-10 text-center text-[var(--muted)]">
          No institutional assignments have been assigned to you yet.
        </div>
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const pct = a.total_problems_count > 0 ? Math.round((a.solved_problems_count / a.total_problems_count) * 100) : 0;
            return (
              <div key={a.id} className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        a.progress_status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : a.progress_status === 'overdue'
                          ? 'bg-rose-500/15 text-rose-500'
                          : a.progress_status === 'in_progress'
                          ? 'bg-blue-500/15 text-blue-500'
                          : 'bg-slate-500/15 text-[var(--muted)]'
                      }`}>
                        {a.progress_status.replace('_', ' ')}
                      </span>
                      {a.is_mandatory ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-400">Mandatory</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-500/15 text-[var(--muted)]">Optional</span>
                      )}
                      <span className="text-xs text-[var(--muted)]">{a.institution_name} • {a.professor_name}</span>
                    </div>
                    <h2 className="text-lg font-bold text-[var(--text)] mt-1">{a.title}</h2>
                    {a.instructions && <p className="text-xs text-[var(--muted)] mt-1">{a.instructions}</p>}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold text-[var(--text)]">{a.solved_problems_count}/{a.total_problems_count} ({pct}%)</div>
                      <div className="text-xs text-[var(--muted)]">Due: {a.due_date}</div>
                    </div>
                    <button
                      onClick={() => handleVerify(a.id)}
                      disabled={verifyingId === a.id}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white hover:opacity-90 flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${verifyingId === a.id ? 'animate-spin' : ''}`} />
                      {verifyingId === a.id ? 'Checking...' : 'Verify Progress'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(a.problems || []).map((p: any) => (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs ${
                        p.is_solved
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-[var(--surface-solid)] border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {p.is_solved ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-[var(--muted)] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text)] truncate">{p.title}</div>
                          <div className="text-[var(--muted)] capitalize">{p.platform} • {p.difficulty}</div>
                        </div>
                      </div>
                      {p.url && (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--accent)] hover:underline flex items-center gap-1 shrink-0 ml-2"
                        >
                          Solve <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
