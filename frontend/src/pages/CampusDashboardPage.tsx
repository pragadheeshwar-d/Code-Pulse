import React, { useEffect, useState } from 'react';
import { GraduationCap, FolderKanban, ClipboardList, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { api } from '../services/api';
import { NavItem } from '../components/Sidebar';

interface CampusDashboardPageProps {
  onNavigate: (tab: NavItem) => void;
}

export const CampusDashboardPage: React.FC<CampusDashboardPageProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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

  if (error || !data) {
    return (
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-8 text-center space-y-3">
        <GraduationCap className="w-10 h-10 text-[var(--accent)] mx-auto" />
        <h2 className="text-lg font-bold text-[var(--text)]">Not Enrolled in an Institution</h2>
        <p className="text-sm text-[var(--muted)]">
          {error || 'Join your college using an Institution Join Code or verified college email in Settings.'}
        </p>
        <button
          onClick={() => onNavigate('settings')}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white"
        >
          Go to Settings → Join Campus
        </button>
      </div>
    );
  }

  const { institution, academic_profile, batches, academic_progress, upcoming_assignments } = data;

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-muted)] text-[var(--accent)]">
              {institution.code}
            </span>
            <span className="text-xs text-[var(--muted)]">Private Campus Workspace</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] mt-1">{institution.name}</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Reg #: <strong>{academic_profile.register_number || '—'}</strong> • {academic_profile.department || '—'} • {academic_profile.academic_year || '—'} {academic_profile.section ? `• Sec ${academic_profile.section}` : ''}
          </p>
        </div>
        <button
          onClick={() => onNavigate('assignments')}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white flex items-center gap-1.5 self-start sm:self-auto"
        >
          <ClipboardList className="w-4 h-4" />
          View All Assignments
        </button>
      </div>

      {/* Academic Progress Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Assigned Problems</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1">{academic_progress.total_assigned_problems || 0}</div>
          <div className="text-xs text-[var(--muted)] mt-1">{academic_progress.total_assignments || 0} published assignments</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Verified Completed</div>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{academic_progress.completed_assigned_problems || 0}</div>
          <div className="text-xs text-[var(--muted)] mt-1">{academic_progress.completion_pct || 0}% completion rate</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5">
          <div className="text-xs text-[var(--muted)]">Overdue Assignments</div>
          <div className="text-2xl font-bold text-rose-500 mt-1">{academic_progress.overdue_assignments || 0}</div>
          <div className="text-xs text-[var(--muted)] mt-1">Separate from public profile</div>
        </div>
      </div>

      {/* Batches & Upcoming Assignments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-[var(--accent)]" />
            My Enrolled Batches
          </h2>
          {batches.length === 0 ? (
            <p className="text-xs text-[var(--muted)] py-6 text-center">You have not been assigned to a batch yet.</p>
          ) : (
            <div className="space-y-2">
              {batches.map((b: any) => (
                <div key={b.id} className="p-3 rounded-xl bg-[var(--surface-solid)] border border-[var(--border)] flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[var(--text)]">{b.name}</div>
                    <div className="text-xs text-[var(--muted)]">{b.department} • {b.academic_year} {b.section ? `• Sec ${b.section}` : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text)]">Upcoming Assignments</h2>
            <button onClick={() => onNavigate('assignments')} className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1">
              Open <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {upcoming_assignments.length === 0 ? (
            <p className="text-xs text-[var(--muted)] py-6 text-center">No assignments assigned yet.</p>
          ) : (
            <div className="space-y-2">
              {upcoming_assignments.map((a: any) => (
                <div key={a.id} className="p-3 rounded-xl bg-[var(--surface-solid)] border border-[var(--border)] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[var(--text)]">{a.title}</div>
                    <div className="text-[var(--muted)] capitalize">{a.platform} • Due {a.due_date}</div>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold capitalize ${
                    a.progress_status === 'completed'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : a.progress_status === 'overdue'
                      ? 'bg-rose-500/15 text-rose-500'
                      : 'bg-blue-500/15 text-blue-500'
                  }`}>
                    {a.progress_status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                    {a.progress_status === 'overdue' && <AlertTriangle className="w-3 h-3" />}
                    {a.solved_problems_count}/{a.total_problems_count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
