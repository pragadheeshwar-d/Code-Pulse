import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Filter,
  Users,
  Flame,
  ExternalLink,
  X,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Award,
  Code2,
  UserPlus,
  FileSpreadsheet,
  Inbox,
  ArrowRightLeft,
  Send
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api } from '../../services/api';
import { CsvImportModal } from '../../components/CsvImportModal';

export const ProfessorStudentsPage: React.FC = () => {
  const [students, setStudents] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [filterOpts, setFilterOpts] = useState<{ departments: string[]; academic_years: string[]; sections: string[] }>({
    departments: [],
    academic_years: [],
    sections: []
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [section, setSection] = useState('');
  const [batchId, setBatchId] = useState('');
  const [activityStatus, setActivityStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  // Student detail modal/drawer
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Add/Invite, CSV, Join Requests & Transfer states
  const [isAddInviteOpen, setIsAddInviteOpen] = useState(false);
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [enrollForm, setEnrollForm] = useState({ register_number: '', department: '', academic_year: '', section: '', batch_id: '' });
  const [enrollMsg, setEnrollMsg] = useState<string | null>(null);
  const [isCsvOpen, setIsCsvOpen] = useState(false);
  const [isRequestsOpen, setIsRequestsOpen] = useState(false);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [transferForm, setTransferForm] = useState({ department: '', academic_year: '', section: '', to_batch_id: '', reason: '' });
  const [transferBusy, setTransferBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.professor.listStudents({
        search: search || undefined,
        department: department || undefined,
        academic_year: academicYear || undefined,
        section: section || undefined,
        batch_id: batchId || undefined,
        activity_status: activityStatus,
        page,
        limit: 20
      });
      setStudents(res.students || []);
      setPagination(res.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 });
      if (res.filter_options) setFilterOpts(res.filter_options);
    } catch (err) {
      console.error('Failed to load students:', err);
    } finally {
      setLoading(false);
    }
  }, [search, department, academicYear, section, batchId, activityStatus, page]);

  const loadJoinRequests = useCallback(() => {
    api.professor.listJoinRequests('pending').then(setJoinRequests).catch(() => {});
  }, []);

  useEffect(() => {
    api.professor.listBatches({ status: 'active' }).then(setBatches).catch(() => {});
    loadJoinRequests();
  }, [loadJoinRequests]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadStudents();
    }, 200);
    return () => clearTimeout(t);
  }, [loadStudents]);

  const openStudentDetail = async (studentId: string) => {
    setSelectedStudentId(studentId);
    setDetailLoading(true);
    try {
      const detail = await api.professor.getStudentDetail(studentId);
      setStudentDetail(detail);
    } catch (err) {
      console.error('Failed to fetch student detail:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" />
            Student Management
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search, filter, and inspect coding performance across all students in your institution.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setLookupEmail('');
              setLookupResult(null);
              setEnrollMsg(null);
              setIsAddInviteOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add / Invite Student
          </button>
          <button
            onClick={() => setIsCsvOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Bulk CSV
          </button>
          <button
            onClick={() => {
              loadJoinRequests();
              setIsRequestsOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 flex items-center gap-1.5"
          >
            <Inbox className="w-3.5 h-3.5" />
            Join Requests
            {joinRequests.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">{joinRequests.length}</span>
            )}
          </button>
          <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
            {pagination.total} Students
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, username, or register #..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700"
          >
            <option value="">All Departments</option>
            {filterOpts.departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            value={academicYear}
            onChange={(e) => {
              setAcademicYear(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700"
          >
            <option value="">All Years</option>
            {filterOpts.academic_years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>

          <select
            value={section}
            onChange={(e) => {
              setSection(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700"
          >
            <option value="">All Sections</option>
            {filterOpts.sections.map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>

          <select
            value={batchId}
            onChange={(e) => {
              setBatchId(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700"
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs text-slate-500 mr-1">Activity:</span>
            {(['all', 'active', 'inactive'] as const).map((status) => (
              <button
                key={status}
                onClick={() => {
                  setActivityStatus(status);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition ${
                  activityStatus === status
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
          {(search || department || academicYear || section || batchId || activityStatus !== 'all') && (
            <button
              onClick={() => {
                setSearch('');
                setDepartment('');
                setAcademicYear('');
                setSection('');
                setBatchId('');
                setActivityStatus('all');
                setPage(1);
              }}
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Students Table */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Academic Info</th>
                <th className="py-3 px-4">Platforms</th>
                <th className="py-3 px-4 text-right">Solved</th>
                <th className="py-3 px-4 text-right">Streak</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Loading students...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No students found matching your filters.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => openStudentDetail(s.id)}
                    className="hover:bg-blue-50/40 cursor-pointer transition"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{s.name}</div>
                      <div className="text-xs text-slate-500">
                        {s.register_number ? `${s.register_number} • ` : ''}
                        {s.username ? `@${s.username}` : s.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div>{s.department || '—'}</div>
                      <div className="text-slate-400">
                        {[s.academic_year, s.section ? `Sec ${s.section}` : null].filter(Boolean).join(' • ') || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(s.connected_platforms || []).length === 0 ? (
                          <span className="text-xs text-slate-400">None</span>
                        ) : (
                          s.connected_platforms.map((p: string) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 capitalize"
                            >
                              {p}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-slate-900">
                      {s.total_solved}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                        <Flame className="w-3.5 h-3.5" />
                        {s.current_streak}d
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {s.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openStudentDetail(s.id);
                        }}
                        className="px-3 py-1 rounded-lg text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.total_pages} ({pagination.total} students)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Student Detail Drawer */}
      {selectedStudentId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm">
          <div className="w-full max-w-3xl bg-white h-full overflow-y-auto shadow-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Student Performance Profile</h2>
                <p className="text-xs text-slate-500">Verified institutional coding analytics & assignments</p>
              </div>
              <button
                onClick={() => {
                  setSelectedStudentId(null);
                  setStudentDetail(null);
                }}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !studentDetail ? (
              <div className="py-16 text-center text-slate-400">Loading student profile...</div>
            ) : (
              <>
                {/* Personal & Academic Info */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{studentDetail.student.name}</h3>
                    <p className="text-xs text-slate-500">{studentDetail.student.email}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      Username: <span className="font-medium">@{studentDetail.student.username || 'unlinked'}</span>
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1">
                    <div>Register #: <span className="font-semibold text-slate-900">{studentDetail.student.register_number || '—'}</span></div>
                    <div>Department: <span className="font-semibold text-slate-900">{studentDetail.student.department || '—'}</span></div>
                    <div>Year & Section: <span className="font-semibold text-slate-900">{[studentDetail.student.academic_year, studentDetail.student.section].filter(Boolean).join(' • ') || '—'}</span></div>
                  </div>
                </div>

                {/* Summary Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] text-slate-500">Total Solved</div>
                    <div className="text-xl font-bold text-slate-900">{studentDetail.summary.total_solved}</div>
                    <div className="text-[10px] text-slate-400">
                      E:{studentDetail.summary.easy_solved} M:{studentDetail.summary.medium_solved} H:{studentDetail.summary.hard_solved}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] text-slate-500">Coding Streak</div>
                    <div className="text-xl font-bold text-amber-600">{studentDetail.summary.current_streak}d</div>
                    <div className="text-[10px] text-slate-400">Best: {studentDetail.summary.longest_streak}d</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] text-slate-500">Weekly / Monthly</div>
                    <div className="text-xl font-bold text-blue-600">{studentDetail.summary.weekly_solved}</div>
                    <div className="text-[10px] text-slate-400">30d: {studentDetail.summary.monthly_solved} solved</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="text-[11px] text-slate-500">Platforms</div>
                    <div className="text-xl font-bold text-purple-600">{studentDetail.summary.connected_platforms_count}</div>
                    <div className="text-[10px] text-slate-400">Connected accounts</div>
                  </div>
                </div>

                {/* Platform-wise Statistics */}
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                    <Code2 className="w-4 h-4 text-blue-600" />
                    Connected Coding Platforms
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {studentDetail.platforms.length === 0 ? (
                      <p className="text-xs text-slate-400 col-span-2">No coding platforms connected yet.</p>
                    ) : (
                      studentDetail.platforms.map((p: any) => (
                        <div key={p.platform} className="rounded-xl border border-slate-200 p-3 bg-white">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold capitalize text-slate-900">{p.platform}</span>
                            <a
                              href={p.profile_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                            >
                              @{p.username}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                            <span>Solved: <strong className="text-slate-900">{p.total_solved ?? 0}</strong></span>
                            <span>Rating: <strong className="text-slate-900">{p.rating ?? 'N/A'}</strong></span>
                            <span>Contests: <strong className="text-slate-900">{p.contest_count ?? 0}</strong></span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* 30-Day Activity Chart */}
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">30-Day Activity</h4>
                  <div className="h-44 rounded-xl border border-slate-200 p-3">
                    {studentDetail.activity_30d.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">No activity in the last 30 days.</div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={studentDetail.activity_30d}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Bar dataKey="problems_solved" name="Solved" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Assignment Completion History */}
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-purple-600" />
                    Assignment Completion History
                  </h4>
                  <div className="space-y-2">
                    {studentDetail.assignments.length === 0 ? (
                      <p className="text-xs text-slate-400">No assignments assigned to this student yet.</p>
                    ) : (
                      studentDetail.assignments.map((a: any) => (
                        <div key={a.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 text-xs">
                          <div>
                            <div className="font-semibold text-slate-900">{a.title}</div>
                            <div className="text-slate-500">Due {a.due_date} • {a.platform}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-700">
                              {a.solved_problems_count}/{a.total_problems_count}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full font-semibold capitalize ${
                              a.progress_status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : a.progress_status === 'overdue'
                                ? 'bg-rose-50 text-rose-700'
                                : a.progress_status === 'in_progress'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              {a.progress_status.replace('_', ' ')}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Recent Coding Activity */}
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 mb-2">Recent Solved Problems</h4>
                  <div className="space-y-1.5">
                    {studentDetail.recent_problems.length === 0 ? (
                      <p className="text-xs text-slate-400">No recent solved problems synced.</p>
                    ) : (
                      studentDetail.recent_problems.slice(0, 10).map((rp: any, i: number) => (
                        <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-medium text-slate-900 truncate">{rp.title}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-slate-500">
                            <span className="capitalize">{rp.platform}</span>
                            <span>{rp.difficulty}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Student Transfer (Department / Year / Section / Batch) */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/60">
                  <h4 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                    <ArrowRightLeft className="w-4 h-4 text-blue-600" />
                    Transfer Department / Year / Batch
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      value={transferForm.department}
                      onChange={(e) => setTransferForm({ ...transferForm, department: e.target.value })}
                      placeholder={studentDetail.student.department || 'New Dept'}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <input
                      value={transferForm.academic_year}
                      onChange={(e) => setTransferForm({ ...transferForm, academic_year: e.target.value })}
                      placeholder={studentDetail.student.academic_year || 'New Year'}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <input
                      value={transferForm.section}
                      onChange={(e) => setTransferForm({ ...transferForm, section: e.target.value })}
                      placeholder={studentDetail.student.section || 'Section'}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <select
                      value={transferForm.to_batch_id}
                      onChange={(e) => setTransferForm({ ...transferForm, to_batch_id: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      <option value="">Keep/Select Batch</option>
                      {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={async () => {
                        setTransferBusy(true);
                        try {
                          await api.professor.transferStudent(studentDetail.student.id, {
                            department: transferForm.department || undefined,
                            academic_year: transferForm.academic_year || undefined,
                            section: transferForm.section || undefined,
                            to_batch_id: transferForm.to_batch_id || undefined,
                            reason: transferForm.reason || undefined
                          });
                          await openStudentDetail(studentDetail.student.id);
                          await loadStudents();
                        } catch (err: any) {
                          alert(err?.message || 'Transfer failed');
                        } finally {
                          setTransferBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700"
                    >
                      {transferBusy ? 'Transferring...' : 'Apply Transfer'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add / Invite Student Modal */}
      {isAddInviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">Add or Invite Student</h3>
              <button onClick={() => setIsAddInviteOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                placeholder="Enter student's email address..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  setEnrollMsg(null);
                  const res = await api.professor.lookupUserByEmail(lookupEmail);
                  setLookupResult(res);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white"
              >
                Check Email
              </button>
            </div>

            {enrollMsg && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">{enrollMsg}</div>
            )}

            {lookupResult && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                {lookupResult.exists ? (
                  <div>
                    <div className="font-bold text-slate-900">Existing Account: {lookupResult.user.name} ({lookupResult.user.email})</div>
                    <div className="text-slate-500 mt-0.5">
                      {lookupResult.belongs_to_this_institution
                        ? 'Already enrolled in your institution.'
                        : lookupResult.belongs_to_other_institution
                        ? `Belongs to another institution (${lookupResult.active_membership?.institution_name}).`
                        : 'Not enrolled in any institution yet. Ready to enroll!'}
                    </div>
                  </div>
                ) : (
                  <div className="text-amber-700 font-medium">
                    No CodePulse account found for this email. You can send an institutional invitation email below.
                  </div>
                )}

                {(!lookupResult.exists || (!lookupResult.belongs_to_this_institution && !lookupResult.belongs_to_other_institution)) && (
                  <div className="space-y-2.5 pt-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input value={enrollForm.register_number} onChange={(e) => setEnrollForm({ ...enrollForm, register_number: e.target.value })} placeholder="Register Number *" className="px-3 py-2 rounded-lg border border-slate-200 bg-white" />
                      <input value={enrollForm.department} onChange={(e) => setEnrollForm({ ...enrollForm, department: e.target.value })} placeholder="Department *" className="px-3 py-2 rounded-lg border border-slate-200 bg-white" />
                      <input value={enrollForm.academic_year} onChange={(e) => setEnrollForm({ ...enrollForm, academic_year: e.target.value })} placeholder="Year (e.g. 2nd Year) *" className="px-3 py-2 rounded-lg border border-slate-200 bg-white" />
                      <input value={enrollForm.section} onChange={(e) => setEnrollForm({ ...enrollForm, section: e.target.value })} placeholder="Section (e.g. A)" className="px-3 py-2 rounded-lg border border-slate-200 bg-white" />
                    </div>
                    <select value={enrollForm.batch_id} onChange={(e) => setEnrollForm({ ...enrollForm, batch_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white">
                      <option value="">Optional: Assign to Batch</option>
                      {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <div className="flex justify-end">
                      {lookupResult.exists ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.professor.addExistingStudent({ email: lookupEmail, ...enrollForm });
                              setEnrollMsg('Student enrolled in your institution!');
                              loadStudents();
                            } catch (err: any) {
                              setEnrollMsg(err?.message || 'Failed to enroll');
                            }
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600"
                        >
                          Enroll Existing Student
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const r = await api.professor.inviteStudent({ email: lookupEmail, ...enrollForm });
                              setEnrollMsg(`Invitation sent to ${r.email}!`);
                            } catch (err: any) {
                              setEnrollMsg(err?.message || 'Failed to send invite');
                            }
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-purple-600 flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Invitation Email
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Join Requests Modal */}
      {isRequestsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">Pending Join Requests</h3>
              <button onClick={() => setIsRequestsOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {joinRequests.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No pending join requests.</div>
              ) : (
                joinRequests.map((req) => (
                  <div key={req.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{req.student_name} ({req.student_email})</div>
                      <div className="text-slate-500">Reg: {req.register_number} • {req.department} • {req.academic_year} {req.section ? `Sec ${req.section}` : ''}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={async () => {
                          await api.professor.reviewJoinRequest(req.id, 'approved');
                          loadJoinRequests();
                          loadStudents();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        onClick={async () => {
                          await api.professor.reviewJoinRequest(req.id, 'rejected', 'Rejected by faculty');
                          loadJoinRequests();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <CsvImportModal
        isOpen={isCsvOpen}
        onClose={() => setIsCsvOpen(false)}
        onSuccess={() => loadStudents()}
      />
    </div>
  );
};
