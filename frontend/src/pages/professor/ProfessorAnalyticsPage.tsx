import React, { useEffect, useState, useCallback } from 'react';
import { BarChart3, Calendar } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { api } from '../../services/api';

const DIFF_COLORS = ['#10B981', '#F59E0B', '#EF4444'];

export const ProfessorAnalyticsPage: React.FC = () => {
  const [period, setPeriod] = useState<'7d' | '30d' | '90d' | 'custom'>('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [batchId, setBatchId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [batches, setBatches] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.professor.listBatches({ status: 'active' }).then(setBatches).catch(() => {});
    api.professor.listStudents({ limit: 100 }).then((r) => setStudents(r.students || [])).catch(() => {});
  }, []);

  const loadAnalytics = useCallback(async () => {
    if (period === 'custom' && (!startDate || !endDate)) return;
    setLoading(true);
    try {
      const res = await api.professor.getAnalytics({
        period: period === 'custom' ? undefined : period,
        start_date: period === 'custom' ? startDate : undefined,
        end_date: period === 'custom' ? endDate : undefined,
        batch_id: batchId || undefined,
        student_id: studentId || undefined
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate, batchId, studentId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const ov = data?.overview || {};
  const diff = data?.difficulty || { easy: 0, medium: 0, hard: 0 };
  const diffPie = [
    { name: 'Easy', value: diff.easy || 0 },
    { name: 'Medium', value: diff.medium || 0 },
    { name: 'Hard', value: diff.hard || 0 }
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-600" />
            Performance Analytics
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time institutional, batch, and individual student coding analytics from verified D1 records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['7d', '30d', '90d', 'custom'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                period === p ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p === '7d' ? 'Last 7 days' : p === '30d' ? 'Last 30 days' : p === '90d' ? 'Last 90 days' : 'Custom'}
            </button>
          ))}
        </div>
      </div>

      {/* Scope Filters */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-4 flex flex-wrap gap-3 items-center">
        <select
          value={batchId}
          onChange={(e) => {
            setBatchId(e.target.value);
            if (e.target.value) setStudentId('');
          }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">All Institution Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>

        <select
          value={studentId}
          onChange={(e) => {
            setStudentId(e.target.value);
            if (e.target.value) setBatchId('');
          }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="">All Students</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>{s.name} ({s.register_number || s.department || 'Student'})</option>
          ))}
        </select>

        {period === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200" />
            <span>to</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-400">Calculating analytics...</div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <div className="text-xs text-slate-500">Scoped Students</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{ov.total_students ?? 0}</div>
            </div>
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <div className="text-xs text-slate-500">Active Students (Range)</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{ov.active_students ?? 0}</div>
            </div>
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <div className="text-xs text-slate-500">Total Problems Solved</div>
              <div className="text-2xl font-bold text-blue-600 mt-1">{(ov.total_problems_solved ?? 0).toLocaleString()}</div>
            </div>
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <div className="text-xs text-slate-500">Avg Problems / Student</div>
              <div className="text-2xl font-bold text-purple-600 mt-1">{ov.avg_problems_per_student ?? 0}</div>
            </div>
          </div>

          {/* Activity Trend + Difficulty */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-2xl bg-white/90 border border-slate-200 p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Coding Activity Trend</h2>
              <div className="h-64">
                {(data?.activity_series || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">No activity recorded in this date range.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.activity_series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="problems_solved" name="Solved" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.2} />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Difficulty Breakdown</h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={diffPie} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={4}>
                      {diffPie.map((_, idx) => (
                        <Cell key={idx} fill={DIFF_COLORS[idx]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-around text-xs text-slate-600 pt-2">
                <span>Easy: <strong>{diff.easy}</strong></span>
                <span>Medium: <strong>{diff.medium}</strong></span>
                <span>Hard: <strong>{diff.hard}</strong></span>
              </div>
            </div>
          </div>

          {/* Platform Breakdown + Batch Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Platform-wise Statistics</h2>
              <div className="space-y-2.5">
                {(data?.platform_stats || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">No connected platform stats available.</p>
                ) : (
                  data.platform_stats.map((ps: any) => (
                    <div key={ps.platform} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <div>
                        <div className="font-bold capitalize text-slate-900">{ps.platform}</div>
                        <div className="text-slate-500">{ps.connected_students} connected students</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-900">{ps.total_solved} solved</div>
                        <div className="text-slate-500">Avg Rating: {ps.avg_rating ?? 'N/A'}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 border border-slate-200 p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Batch-wise Assignment Completion (%)</h2>
              <div className="h-56">
                {(data?.batch_comparison || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">No batches created yet.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.batch_comparison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                      <Tooltip formatter={(val: any) => `${val}%`} />
                      <Bar dataKey="avg_completion_pct" name="Avg Completion %" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
