import React, { useEffect, useState, useCallback } from 'react';
import { Medal, Flame, Info } from 'lucide-react';
import { api } from '../services/api';

export const CampusLeaderboardPage: React.FC = () => {
  const [scope, setScope] = useState<'overall' | 'weekly' | 'monthly'>('overall');
  const [department, setDepartment] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.campus.getLeaderboard({ scope, department: department || undefined });
      setData(res);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load campus leaderboard');
    } finally {
      setLoading(false);
    }
  }, [scope, department]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] flex items-center gap-2">
            <Medal className="w-6 h-6 text-[var(--accent)]" />
            {data?.institution_name ? `${data.institution_name} Leaderboard` : 'Campus Leaderboard'}
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Scoped strictly to students enrolled in your institution.
          </p>
        </div>
        <div className="flex gap-2">
          {(['overall', 'weekly', 'monthly'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScope(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                scope === s ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface-solid)] border border-[var(--border)] text-[var(--muted)]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {data?.formula && (
        <div className="flex items-center gap-2 text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] px-4 py-2.5 rounded-xl">
          <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span><strong>Ranking:</strong> {data.formula}</span>
        </div>
      )}

      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] uppercase text-[var(--muted)]">
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Total Solved</th>
                <th className="py-3 px-4 text-right">Streak</th>
                <th className="py-3 px-4 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-[var(--muted)]">Loading campus rankings...</td></tr>
              ) : (data?.entries || []).length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-[var(--muted)]">No campus rankings available yet.</td></tr>
              ) : (
                data.entries.map((e: any) => (
                  <tr key={e.id}>
                    <td className="py-3 px-4 font-bold text-[var(--text)]">#{e.rank}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--text)]">{e.name}</div>
                      <div className="text-xs text-[var(--muted)]">{e.register_number || ''}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--muted)]">{e.department || '—'}</td>
                    <td className="py-3 px-4 text-right font-bold text-[var(--text)]">{e.total_solved}</td>
                    <td className="py-3 px-4 text-right text-xs text-amber-500 font-semibold">
                      <span className="inline-flex items-center gap-1"><Flame className="w-3.5 h-3.5" />{e.current_streak}d</span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[var(--accent)]">{e.score}</td>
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
