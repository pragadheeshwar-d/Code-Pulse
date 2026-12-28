import React, { useEffect, useState, useCallback } from 'react';
import { Building2, KeyRound, Plus } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorDepartmentsPage: React.FC = () => {
  const [departments, setDepartments] = useState<any[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [joinCodeInfo, setJoinCodeInfo] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.phase6.listDepartments();
      setDepartments(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load departments.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setError(null);
    try {
      await api.phase6.createDepartment({ code: code.trim(), name: name.trim() });
      setCode('');
      setName('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to create department.');
    }
  };

  const handleRotateCode = async () => {
    setError(null);
    try {
      const res = await api.phase6.rotateJoinCode({ expires_in_days: 30 });
      setJoinCodeInfo(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to rotate enrollment code (Institution Admin required).');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-[var(--accent)]" />
          <h1 className="text-lg font-bold text-[var(--text)]">Departments & Enrollment Code</h1>
        </div>
        <button
          type="button"
          onClick={handleRotateCode}
          className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--accent)]/40 text-xs text-[var(--text)]"
        >
          <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
          Rotate Join Code
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}
      {joinCodeInfo && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 font-mono">
          Active Join Code: <strong>{joinCodeInfo.join_code}</strong> (expires {new Date(joinCodeInfo.join_code_expires_at).toLocaleDateString()})
        </div>
      )}

      <form onSubmit={handleCreateDept} className="glass-card rounded-2xl p-4 border border-[var(--border)] flex flex-wrap gap-3">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Code (e.g. CSE)"
          required
          className="px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] w-36"
        />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Department name"
          required
          className="px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] flex-1 min-w-[200px]"
        />
        <button type="submit" className="liquid-btn inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold">
          <Plus className="w-3.5 h-3.5" />
          Add Department
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {departments.map((d) => (
          <div key={d.id} className="glass-card rounded-xl p-4 border border-[var(--border)]">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[var(--accent)]">{d.code}</span>
              <span className="text-[10px] font-mono uppercase text-[var(--muted)]">{d.status}</span>
            </div>
            <div className="text-sm font-semibold text-[var(--text)] mt-1">{d.name}</div>
            <div className="text-[11px] text-[var(--muted)] mt-1">{d.student_count ?? 0} active students</div>
          </div>
        ))}
      </div>
    </div>
  );
};
