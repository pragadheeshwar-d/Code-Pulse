import React, { useEffect, useState, useCallback } from 'react';
import { Medal, Flame, Info } from 'lucide-react';
import { api } from '../../services/api';

type ScopeType = 'overall' | 'department' | 'batch' | 'weekly' | 'monthly' | 'assignment';

export const ProfessorLeaderboardPage: React.FC = () => {
  const [scope, setScope] = useState<ScopeType>('overall');
  const [department, setDepartment] = useState('');
  const [batchId, setBatchId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [batches, setBatches] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.professor.listBatches({ status: 'active' }).then(setBatches).catch(() => {});
    api.professor.listAssignments({ status: 'published' }).then(setAssignments).catch(() => {});
    api.professor.listStudents({ limit: 1 }).then((r) => {
      if (r.filter_options?.departments) setDepartments(r.filter_options.departments);
    }).catch(() => {});
  }, []);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.professor.getLeaderboard({
        scope,
        department: scope === 'department' ? department : undefined,
        batch_id: scope === 'batch' ? batchId : undefined,
        assignment_id: scope === 'assignment' ? assignmentId : undefined,
        limit: 50
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }, [scope, department, batchId, assignmentId]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Medal className="w-6 h-6 text-purple-600" />
            Institutional Leaderboard
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Rankings strictly scoped to your institution&apos;s verified students.
          </p>
        </div>
      </div>

      {/* Scope Tabs & Sub-filters */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {([
            { id: 'overall', label: 'Overall Institution' },
            { id: 'department', label: 'Department-wise' },
            { id: 'batch', label: 'Batch-wise' },
            { id: 'weekly', label: 'Weekly' },
            { id: 'monthly', label: 'Monthly' },
            { id: 'assignment', label: 'Assignment' }
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setScope(t.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                scope === t.id
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {scope === 'department' && (
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        )}
        {scope === 'batch' && (
          <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">Select Batch...</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        {scope === 'assignment' && (
          <select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">Select Assignment...</option>
            {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
        )}

        {result?.formula && (
          <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
            <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span><strong>Ranking Formula:</strong> {result.formula}</span>
          </div>
        )}
      </div>

      {/* Leaderboard Table */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Department</th>
                {scope === 'assignment' ? (
                  <>
                    <th className="py-3 px-4 text-right">Solved</th>
                    <th className="py-3 px-4 text-right">Completion %</th>
                  </>
                ) : (
                  <>
                    <th className="py-3 px-4 text-right">Total Solved</th>
                    <th className="py-3 px-4 text-right">7d / 30d</th>
                    <th className="py-3 px-4 text-right">Streak</th>
                    <th className="py-3 px-4 text-right">Score</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="py-12 text-center text-slate-400">Loading rankings...</td></tr>
              ) : (result?.entries || []).length === 0 ? (
                <tr><td colSpan={6} className="py-12 text-center text-slate-400">No entries found for this leaderboard scope.</td></tr>
              ) : (
                result.entries.map((entry: any) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold ${
                        entry.rank === 1
                          ? 'bg-amber-100 text-amber-700'
                          : entry.rank === 2
                          ? 'bg-slate-200 text-slate-700'
                          : entry.rank === 3
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        #{entry.rank}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{entry.name}</div>
                      <div className="text-xs text-slate-500">{entry.register_number || (entry.username ? `@${entry.username}` : '')}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {entry.department || '—'} {entry.academic_year ? `• ${entry.academic_year}` : ''}
                    </td>
                    {scope === 'assignment' ? (
                      <>
                        <td className="py-3 px-4 text-right font-semibold">{entry.solved_problems_count}/{entry.total_problems_count}</td>
                        <td className="py-3 px-4 text-right font-bold text-blue-600">{entry.score}%</td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-4 text-right font-bold text-slate-900">{entry.total_solved}</td>
                        <td className="py-3 px-4 text-right text-xs text-slate-500">{entry.weekly_solved} / {entry.monthly_solved}</td>
                        <td className="py-3 px-4 text-right">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                            <Flame className="w-3.5 h-3.5" />
                            {entry.current_streak}d
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-purple-600">{entry.score}</td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
