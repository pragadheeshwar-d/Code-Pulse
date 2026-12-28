import React, { useEffect, useState, useCallback } from 'react';
import { GraduationCap, ClipboardList, CheckCircle2, Users, KeyRound } from 'lucide-react';
import { api } from '../services/api';
import { NavItem } from '../components/Sidebar';

interface CampusDashboardPageProps {
  onNavigate: (tab: NavItem) => void;
}

export const CampusDashboardPage: React.FC<CampusDashboardPageProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [joinCode, setJoinCode] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinSuccess, setJoinSuccess] = useState<string | null>(null);

  const loadOverview = useCallback(() => {
    setLoading(true);
    api.campus
      .getOverview()
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: any) => setError(err?.message || 'Unable to load campus workspace'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleDirectJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoinSuccess(null);
    if (!joinCode.trim()) {
      setJoinError('Please enter an institution code.');
      return;
    }
    setJoining(true);
    try {
      const res = await api.joinInstitutionDirect({
        join_code: joinCode.trim(),
        register_number: registerNumber.trim() || undefined,
        department: department.trim() || undefined,
        academic_year: academicYear.trim() || undefined
      });
      setJoinSuccess(`Enrolled in ${res.institution.name}.`);
      setJoinCode('');
      loadOverview();
    } catch (err: any) {
      setJoinError(err?.message || 'Unable to enroll with that institution code.');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
          <div className="h-28 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
          <div className="h-28 rounded-2xl bg-[var(--surface)] border border-[var(--border)]" />
        </div>
      </div>
    );
  }

  if (error || !data || !data.institution) {
    return (
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-6 sm:p-8 max-w-xl mx-auto space-y-5">
        <div className="text-center space-y-2">
          <GraduationCap className="w-10 h-10 text-[var(--accent)] mx-auto" />
          <h2 className="text-lg font-bold text-[var(--text)]">Join Your Institution</h2>
          <p className="text-xs text-[var(--muted)]">
            {error || 'You are currently using CodePulse independently. Enter your institution code to unlock your campus leaderboard, courses, and assignments.'}
          </p>
        </div>

        {joinError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
            {joinError}
          </div>
        )}
        {joinSuccess && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{joinSuccess}</span>
          </div>
        )}

        <form onSubmit={handleDirectJoin} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text)] mb-1">Institution Code *</label>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="e.g. CS-2026-JOIN"
                required
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text)] mb-1">Roll / Reg #</label>
              <input
                type="text"
                value={registerNumber}
                onChange={(e) => setRegisterNumber(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text)] mb-1">Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. CSE"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text)] mb-1">Academic Year</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="e.g. 2026"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={joining}
            className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white disabled:opacity-50"
          >
            {joining ? 'Enrolling...' : 'Enroll in Institution'}
          </button>
        </form>
      </div>
    );
  }

  const { institution, academic_profile, academic_progress, assignments = [], upcoming_assignments, peers = 0 } = data;
  const displayAssignments = upcoming_assignments || assignments || [];
  const regNum = academic_profile?.register_number || institution.register_number || '—';
  const dept = academic_profile?.department || institution.department || '—';
  const yr = academic_profile?.academic_year || institution.academic_year || '—';
  const sec = academic_profile?.section || institution.section || '';

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-muted)] text-[var(--accent)]">
              {institution.code}
            </span>
            <span className="text-xs text-[var(--muted)]">Active Campus Membership</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] mt-1">{institution.name}</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Reg #: <strong>{regNum}</strong> • {dept} • {yr} {sec ? `• Sec ${sec}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('campus-leaderboard')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--border)] text-[var(--text)]"
          >
            Campus Leaderboard
          </button>
          <button
            onClick={() => onNavigate('assignments')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white flex items-center gap-1.5"
          >
            <ClipboardList className="w-4 h-4" />
            Assignments
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Active Students</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1 flex items-center gap-2">
            <Users className="w-5 h-5 text-[var(--accent)]" />
            {peers}
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">In your institution</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Published Assignments</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1">
            {academic_progress?.total_assignments ?? displayAssignments.length}
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">Read from stored progress</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Completed Problems</div>
          <div className="text-2xl font-bold text-emerald-500 mt-1">
            {academic_progress?.completed_assigned_problems ?? 0}
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">Evidence-based evaluation (Phase 6)</div>
        </div>
      </div>

      {displayAssignments.length > 0 && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--text)]">Recent Assignments</h2>
          <div className="space-y-2">
            {displayAssignments.map((a: any) => (
              <div key={a.id} className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">{a.title}</div>
                  {a.due_date && <div className="text-[11px] text-[var(--muted)]">Due: {new Date(a.due_date).toLocaleDateString()}</div>}
                </div>
                <span className="text-[11px] font-mono text-[var(--accent)] uppercase">{a.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
