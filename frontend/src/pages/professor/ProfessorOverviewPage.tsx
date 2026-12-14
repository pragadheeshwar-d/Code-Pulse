import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  FolderKanban,
  ClipboardList,
  AlertTriangle,
  Code2,
  TrendingUp,
  ArrowRight,
  Award
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { api } from '../../services/api';
import { NavItem } from '../../components/Sidebar';

interface ProfessorOverviewPageProps {
  onNavigate: (tab: NavItem) => void;
}

export const ProfessorOverviewPage: React.FC<ProfessorOverviewPageProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    api.professor
      .getOverview()
      .then((res) => {
        if (mounted) {
          setData(res);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (mounted) setError(err?.message || 'Failed to load institutional overview');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-20 rounded-2xl bg-white/70 border border-slate-200" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white/70 border border-slate-200" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white/70 border border-slate-200" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-rose-800">
        <h2 className="text-lg font-semibold">Unable to load Professor Overview</h2>
        <p className="text-sm mt-1">{error}</p>
      </div>
    );
  }

  const m = data?.metrics || {};
  const inst = data?.institution;

  const kpis = [
    {
      label: 'Total Students',
      value: m.total_students ?? 0,
      sub: `${m.active_students_7d ?? 0} active (7d)`,
      icon: Users,
      accent: 'from-blue-600 to-indigo-600',
      onClick: () => onNavigate('prof-students')
    },
    {
      label: 'Total Problems Solved',
      value: (m.total_problems_solved ?? 0).toLocaleString(),
      sub: `Avg ${m.avg_problems_per_student ?? 0} / student`,
      icon: Code2,
      accent: 'from-purple-600 to-indigo-600',
      onClick: () => onNavigate('prof-analytics')
    },
    {
      label: 'Active Batches',
      value: m.total_batches ?? 0,
      sub: 'Institutional cohorts',
      icon: FolderKanban,
      accent: 'from-blue-500 to-cyan-600',
      onClick: () => onNavigate('prof-batches')
    },
    {
      label: 'Active Assignments',
      value: m.active_assignments ?? 0,
      sub: `${m.overdue_submissions ?? 0} overdue submissions`,
      icon: ClipboardList,
      accent: 'from-violet-600 to-purple-600',
      onClick: () => onNavigate('prof-assignments')
    }
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-sm p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              {inst?.code || 'INSTITUTION'}
            </span>
            <span className="text-xs text-slate-500">Professor Command Center</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            {inst?.name || 'Institutional Overview'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor student coding velocity, batch progress, and verified assignment completion.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('prof-assignments')}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 shadow-sm transition flex items-center gap-1.5"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            New Assignment
          </button>
          <button
            onClick={() => onNavigate('prof-reports')}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
          >
            Export Reports
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              onClick={kpi.onClick}
              className="text-left rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-blue-300 transition p-5 group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${kpi.accent} flex items-center justify-center text-white shadow-sm`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{kpi.value}</div>
              <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
                <span>{kpi.sub}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Charts + Top Performers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                14-Day Institutional Coding Activity
              </h2>
              <p className="text-xs text-slate-500">Problems solved & active students per day</p>
            </div>
            <button
              onClick={() => onNavigate('prof-analytics')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Full Analytics →
            </button>
          </div>
          <div className="h-64">
            {(data?.weekly_trend || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No coding activity recorded in the last 14 days.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.weekly_trend}>
                  <defs>
                    <linearGradient id="profSolvedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="problems_solved"
                    name="Problems Solved"
                    stroke="#4F46E5"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#profSolvedGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top Performers */}
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-purple-600" />
              Top Students
            </h2>
            <button
              onClick={() => onNavigate('prof-leaderboard')}
              className="text-xs font-semibold text-purple-600 hover:text-purple-700"
            >
              Leaderboard →
            </button>
          </div>
          <div className="space-y-2.5 flex-1">
            {(data?.top_students || []).length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">No student data available yet.</p>
            ) : (
              data.top_students.map((s: any, idx: number) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{s.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {s.register_number || s.username || 'Student'} • {s.department || 'General'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-900">{s.total_solved}</p>
                    <p className="text-[10px] text-slate-500">{s.current_streak}d streak</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Assignments + Inactive Students Alert */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Assignments</h2>
            <button
              onClick={() => onNavigate('prof-assignments')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Manage All →
            </button>
          </div>
          <div className="space-y-3">
            {(data?.recent_assignments || []).length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No assignments created yet.</p>
            ) : (
              data.recent_assignments.map((a: any) => {
                const pct = a.total_assigned > 0 ? Math.round((a.completed_count / a.total_assigned) * 100) : 0;
                return (
                  <div key={a.id} className="p-3 rounded-xl border border-slate-100 bg-slate-50/70">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">{a.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 capitalize">
                        {a.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
                      <span>Due: {a.due_date} • {a.platform}</span>
                      <span>{a.completed_count}/{a.total_assigned} completed ({pct}%)</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Inactive Students (7+ Days)
            </h2>
            <button
              onClick={() => onNavigate('prof-students')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View Directory →
            </button>
          </div>
          <div className="space-y-2.5">
            {(data?.inactive_students || []).length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-emerald-600">
                <UserCheck className="w-4 h-4" />
                All students have recent coding activity!
              </div>
            ) : (
              data.inactive_students.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/60 border border-amber-100">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500">
                      {s.register_number || 'No Reg#'} • {s.department || 'N/A'} {s.academic_year || ''}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-amber-700 flex items-center gap-1">
                    <UserX className="w-3.5 h-3.5" />
                    {s.last_activity_date || 'Never active'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
