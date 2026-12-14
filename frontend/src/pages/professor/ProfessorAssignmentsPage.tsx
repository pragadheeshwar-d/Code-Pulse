import React, { useEffect, useState, useCallback } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  Send,
  Calendar,
  RefreshCw,
  X,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
  Ban,
  Edit3
} from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorAssignmentsPage: React.FC = () => {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Assignment Detail
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [syncing, setSyncing] = useState(false);

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    instructions: '',
    platform: 'leetcode' as 'leetcode' | 'codechef' | 'codeforces' | 'geeksforgeeks' | 'multi',
    difficulty: 'Mixed' as 'Easy' | 'Medium' | 'Hard' | 'Mixed',
    is_mandatory: true,
    start_date: new Date().toISOString().split('T')[0],
    due_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
  });
  const [selectedProblems, setSelectedProblems] = useState<any[]>([]);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // Problem catalog search
  const [probSearch, setProbSearch] = useState('');
  const [probPlatform, setProbPlatform] = useState('all');
  const [probDifficulty, setProbDifficulty] = useState('all');
  const [probTopic, setProbTopic] = useState('');
  const [catalogResults, setCatalogResults] = useState<any[]>([]);
  const [searchingCatalog, setSearchingCatalog] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.professor.listAssignments({ status: statusFilter, search: search || undefined });
      setAssignments(data || []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    api.professor.listBatches({ status: 'active' }).then(setBatches).catch(() => {});
    api.professor.listStudents({ limit: 100 }).then((r) => setStudents(r.students || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(loadAssignments, 150);
    return () => clearTimeout(t);
  }, [loadAssignments]);

  const searchProblems = useCallback(async () => {
    setSearchingCatalog(true);
    try {
      const res = await api.professor.searchProblems({
        platform: probPlatform,
        difficulty: probDifficulty,
        topic: probTopic || undefined,
        search: probSearch || undefined,
        limit: 50
      });
      setCatalogResults(res || []);
    } finally {
      setSearchingCatalog(false);
    }
  }, [probPlatform, probDifficulty, probTopic, probSearch]);

  useEffect(() => {
    if (!isModalOpen) return;
    const t = setTimeout(searchProblems, 200);
    return () => clearTimeout(t);
  }, [isModalOpen, searchProblems]);

  const openDetail = async (id: string) => {
    setSelectedId(id);
    const d = await api.professor.getAssignmentDetail(id);
    setDetail(d);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      title: '',
      description: '',
      instructions: '',
      platform: 'leetcode',
      difficulty: 'Mixed',
      is_mandatory: true,
      start_date: new Date().toISOString().split('T')[0],
      due_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
    });
    setSelectedProblems([]);
    setSelectedBatchIds([]);
    setSelectedStudentIds([]);
    setIsModalOpen(true);
  };

  const openEditDraft = async (a: any) => {
    const d = await api.professor.getAssignmentDetail(a.id);
    setEditingId(a.id);
    setForm({
      title: a.title,
      description: a.description || '',
      instructions: a.instructions || '',
      platform: a.platform,
      difficulty: a.difficulty || 'Mixed',
      is_mandatory: Boolean(a.is_mandatory),
      start_date: a.start_date,
      due_date: a.due_date
    });
    setSelectedProblems(d.problems || []);
    setSelectedBatchIds((d.targets || []).filter((t: any) => t.target_type === 'batch').map((t: any) => t.batch_id));
    setSelectedStudentIds((d.targets || []).filter((t: any) => t.target_type === 'student').map((t: any) => t.student_id));
    setIsModalOpen(true);
  };

  const handleSubmit = async (publish: boolean) => {
    if (!form.title.trim()) return alert('Assignment title is required');
    if (selectedProblems.length === 0) return alert('Select at least one problem from the catalog');
    if (selectedBatchIds.length === 0 && selectedStudentIds.length === 0) {
      return alert('Target at least one batch or student');
    }

    const payload = {
      ...form,
      publish,
      problems: selectedProblems.map((p) => ({
        platform: p.platform,
        external_problem_id: p.external_problem_id,
        title: p.title,
        url: p.url || '',
        difficulty: p.difficulty || 'Medium',
        topic: p.topic || null,
        practice_problem_id: p.practice_problem_id || null,
        catalog_problem_id: p.catalog_problem_id || null
      })),
      batch_ids: selectedBatchIds,
      student_ids: selectedStudentIds
    };

    try {
      if (editingId) {
        await api.professor.updateAssignment(editingId, payload);
        if (publish) await api.professor.publishAssignment(editingId);
      } else {
        await api.professor.createAssignment(payload);
      }
      setIsModalOpen(false);
      await loadAssignments();
      if (selectedId) await openDetail(selectedId);
    } catch (err: any) {
      alert(err?.message || 'Failed to save assignment');
    }
  };

  const handlePublish = async (id: string) => {
    await api.professor.publishAssignment(id);
    await loadAssignments();
    if (selectedId === id) await openDetail(id);
  };

  const handleExtend = async (id: string) => {
    const nextDate = prompt('Enter new due date (YYYY-MM-DD):', detail?.assignment?.due_date || '');
    if (!nextDate || !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    await api.professor.extendAssignment(id, nextDate);
    await loadAssignments();
    if (selectedId === id) await openDetail(id);
  };

  const handleCancel = async (id: string) => {
    if (!confirm('Cancel this assignment?')) return;
    await api.professor.cancelAssignment(id);
    await loadAssignments();
    if (selectedId === id) await openDetail(id);
  };

  const handleSyncProgress = async (id: string) => {
    setSyncing(true);
    try {
      const updated = await api.professor.syncAssignmentProgress(id);
      setDetail(updated);
      await loadAssignments();
    } finally {
      setSyncing(false);
    }
  };

  const toggleProblem = (p: any) => {
    const key = `${p.platform}:${p.external_problem_id}`;
    const exists = selectedProblems.some((sp) => `${sp.platform}:${sp.external_problem_id}` === key);
    if (exists) {
      setSelectedProblems((prev) => prev.filter((sp) => `${sp.platform}:${sp.external_problem_id}` !== key));
    } else {
      setSelectedProblems((prev) => [...prev, p]);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-blue-600" />
            Problem Assignment System
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Assign verified coding problems from LeetCode, CodeChef, Codeforces & GeeksforGeeks and track real completion.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 shadow-sm flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Create Assignment
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assignments..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {['all', 'published', 'draft', 'cancelled'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                statusFilter === st ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Assignments List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-slate-400">Loading assignments...</div>
        ) : assignments.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 rounded-2xl bg-white/90 border border-slate-200">
            No assignments found. Click "Create Assignment" to assign coding problems.
          </div>
        ) : (
          assignments.map((a) => {
            const pct = a.total_assigned > 0 ? Math.round((a.completed_count / a.total_assigned) * 100) : 0;
            return (
              <div
                key={a.id}
                onClick={() => openDetail(a.id)}
                className={`rounded-2xl bg-white/90 border p-5 cursor-pointer transition hover:shadow-md ${
                  selectedId === a.id ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        a.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : a.status === 'draft'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}>
                        {a.status}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 capitalize">{a.platform}</span>
                      {a.is_mandatory ? (
                        <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">Mandatory</span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">Optional</span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1.5">{a.title}</h3>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {a.status === 'draft' && (
                      <>
                        <button onClick={() => openEditDraft(a)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600" title="Edit Draft">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handlePublish(a.id)} className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                          Publish
                        </button>
                      </>
                    )}
                    {a.status === 'published' && (
                      <>
                        <button onClick={() => handleExtend(a.id)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600" title="Extend Deadline">
                          <Calendar className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleCancel(a.id)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Cancel">
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-3 text-xs text-slate-500 flex items-center justify-between">
                  <span>{a.problem_count} problems • Due {a.due_date}</span>
                  <span className="font-semibold text-slate-700">{a.completed_count}/{a.total_assigned} completed ({pct}%)</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-blue-600 to-purple-600" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Assignment Detail Panel */}
      {selectedId && detail && (
        <div className="rounded-2xl bg-white/95 border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{detail.assignment.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Start: {detail.assignment.start_date} • Due: {detail.assignment.due_date} • {detail.problems.length} problems
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleSyncProgress(selectedId)}
                disabled={syncing}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Verifying...' : 'Verify Completion'}
              </button>
            </div>
          </div>

          {/* Problems in Assignment */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Assigned Problems</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {detail.problems.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{p.title}</div>
                    <div className="text-slate-500 capitalize">{p.platform} • {p.difficulty}</div>
                  </div>
                  {p.url && (
                    <a href={p.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline flex items-center gap-1">
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Batch-wise Completion */}
          {detail.batch_completion?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Batch-wise Completion</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {detail.batch_completion.map((bc: any) => (
                  <div key={bc.batch_id} className="p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="font-bold text-slate-900">{bc.batch_name}</div>
                    <div className="text-slate-500 mt-1">
                      Completed: <strong className="text-emerald-600">{bc.completed_count || 0}</strong>/{bc.total_students || 0} • Overdue: <strong className="text-rose-600">{bc.overdue_count || 0}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Student-wise Completion Table */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Student-wise Completion</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-2 px-3">Student</th>
                    <th className="py-2 px-3">Register #</th>
                    <th className="py-2 px-3">Progress</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.student_progress.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        {detail.assignment.status === 'draft' ? 'Publish assignment to track student progress.' : 'No students targeted.'}
                      </td>
                    </tr>
                  ) : (
                    detail.student_progress.map((sp: any) => (
                      <tr key={sp.id}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{sp.name}</td>
                        <td className="py-2.5 px-3 text-slate-500">{sp.register_number || '—'}</td>
                        <td className="py-2.5 px-3 font-semibold">{sp.solved_problems_count}/{sp.total_problems_count}</td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold capitalize ${
                            sp.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : sp.status === 'overdue'
                              ? 'bg-rose-50 text-rose-700'
                              : sp.status === 'in_progress'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {sp.status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                            {sp.status === 'overdue' && <AlertTriangle className="w-3 h-3" />}
                            {sp.status === 'in_progress' && <Clock className="w-3 h-3" />}
                            {sp.status.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Assignment Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">{editingId ? 'Edit Draft Assignment' : 'Create Coding Assignment'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Basic Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700">Assignment Title *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Week 4: Dynamic Programming & Graphs"
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Primary Platform</label>
                <select
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: e.target.value as any })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="leetcode">LeetCode</option>
                  <option value="codeforces">Codeforces</option>
                  <option value="codechef">CodeChef</option>
                  <option value="geeksforgeeks">GeeksforGeeks</option>
                  <option value="multi">Multi-Platform</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Difficulty</label>
                <select
                  value={form.difficulty}
                  onChange={(e) => setForm({ ...form, difficulty: e.target.value as any })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                  <option value="Mixed">Mixed</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Start Date *</label>
                <input
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Due Date *</label>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700">Description & Instructions</label>
                <textarea
                  rows={2}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  placeholder="Instructions for students..."
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_mandatory}
                  onChange={(e) => setForm({ ...form, is_mandatory: e.target.checked })}
                  className="accent-blue-600"
                />
                Mandatory Assignment
              </label>
            </div>

            {/* Real Problem Search from Catalog */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase text-slate-700">Select Free Problems ({selectedProblems.length} selected)</h4>
                <button
                  type="button"
                  disabled={syncingCatalog}
                  onClick={async () => {
                    setSyncingCatalog(true);
                    try {
                      await api.professor.syncCatalog((probPlatform === 'all' ? 'all' : probPlatform) as any);
                      await searchProblems();
                    } finally {
                      setSyncingCatalog(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingCatalog ? 'animate-spin' : ''}`} />
                  {syncingCatalog ? 'Syncing Free Catalog...' : 'Sync Free Catalog'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  value={probSearch}
                  onChange={(e) => setProbSearch(e.target.value)}
                  placeholder="Search problem name or ID..."
                  className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <select value={probPlatform} onChange={(e) => setProbPlatform(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs">
                  <option value="all">All Platforms</option>
                  <option value="leetcode">LeetCode</option>
                  <option value="codeforces">Codeforces</option>
                  <option value="codechef">CodeChef</option>
                  <option value="geeksforgeeks">GeeksforGeeks</option>
                </select>
                <select value={probDifficulty} onChange={(e) => setProbDifficulty(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs">
                  <option value="all">All Difficulties</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
              <div className="max-h-44 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                {searchingCatalog ? (
                  <div className="py-6 text-center text-xs text-slate-400">Searching problem catalog...</div>
                ) : catalogResults.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No matching problems found in catalog.</div>
                ) : (
                  catalogResults.map((p) => {
                    const checked = selectedProblems.some((sp) => `${sp.platform}:${sp.external_problem_id}` === `${p.platform}:${p.external_problem_id}`);
                    return (
                      <label key={`${p.platform}:${p.external_problem_id}`} className="flex items-center justify-between p-2.5 hover:bg-blue-50/40 cursor-pointer text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{p.title}</div>
                          <div className="text-slate-500 capitalize">{p.platform} • {p.difficulty} • {p.topic || 'DSA'}</div>
                        </div>
                        <input type="checkbox" checked={checked} onChange={() => toggleProblem(p)} className="accent-blue-600" />
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* Target Batches & Individual Students */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl p-3">
                <h4 className="text-xs font-bold uppercase text-slate-700 mb-2">Target Batches ({selectedBatchIds.length})</h4>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {batches.map((b) => {
                    const checked = selectedBatchIds.includes(b.id);
                    return (
                      <label key={b.id} className="flex items-center justify-between text-xs p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                        <span>{b.name} ({b.student_count})</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSelectedBatchIds((prev) => checked ? prev.filter((id) => id !== b.id) : [...prev, b.id])}
                          className="accent-blue-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="border border-slate-200 rounded-xl p-3">
                <h4 className="text-xs font-bold uppercase text-slate-700 mb-2">Target Individual Students ({selectedStudentIds.length})</h4>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {students.map((s) => {
                    const checked = selectedStudentIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center justify-between text-xs p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                        <span>{s.name} ({s.register_number || s.department || 'Student'})</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSelectedStudentIds((prev) => checked ? prev.filter((id) => id !== s.id) : [...prev, s.id])}
                          className="accent-blue-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700">
                Cancel
              </button>
              <button onClick={() => handleSubmit(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-white">
                Save as Draft
              </button>
              <button onClick={() => handleSubmit(true)} className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5" />
                Publish Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
