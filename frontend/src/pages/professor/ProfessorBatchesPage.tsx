import React, { useEffect, useState, useCallback } from 'react';
import {
  FolderKanban,
  Plus,
  Search,
  Users,
  Trash2,
  Archive,
  Edit3,
  UserPlus,
  X,
  Check
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api } from '../../services/api';

export const ProfessorBatchesPage: React.FC = () => {
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');

  // Create / Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<any>(null);
  const [form, setForm] = useState({ name: '', department: '', academic_year: '', section: '', description: '' });
  const [saving, setSaving] = useState(false);

  // Batch Detail & Bulk Student Assignment
  const [selectedBatch, setSelectedBatch] = useState<any>(null);
  const [batchDetail, setBatchDetail] = useState<any>(null);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.professor.listBatches({ search: search || undefined, status: statusFilter });
      setBatches(data || []);
    } catch (err) {
      console.error('Failed to load batches:', err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(loadBatches, 150);
    return () => clearTimeout(t);
  }, [loadBatches]);

  const openCreateModal = () => {
    setEditingBatch(null);
    setForm({ name: '', department: '', academic_year: '', section: '', description: '' });
    setIsFormOpen(true);
  };

  const openEditModal = (batch: any) => {
    setEditingBatch(batch);
    setForm({
      name: batch.name || '',
      department: batch.department || '',
      academic_year: batch.academic_year || '',
      section: batch.section || '',
      description: batch.description || ''
    });
    setIsFormOpen(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingBatch) {
        await api.professor.updateBatch(editingBatch.id, form);
      } else {
        await api.professor.createBatch(form);
      }
      setIsFormOpen(false);
      await loadBatches();
    } catch (err: any) {
      alert(err?.message || 'Failed to save batch');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveOrDelete = async (batchId: string, hard = false) => {
    if (!confirm(hard ? 'Permanently delete this batch?' : 'Archive this batch? Students will not be deleted.')) return;
    await api.professor.deleteBatch(batchId, hard);
    if (selectedBatch?.id === batchId) {
      setSelectedBatch(null);
      setBatchDetail(null);
    }
    await loadBatches();
  };

  const openBatchDetail = async (batch: any) => {
    setSelectedBatch(batch);
    const detail = await api.professor.getBatchDetail(batch.id);
    setBatchDetail(detail);
  };

  const openBulkAssign = async () => {
    setIsAssignOpen(true);
    setSelectedStudentIds([]);
    const res = await api.professor.listStudents({ limit: 100 });
    setAllStudents(res.students || []);
  };

  const handleBulkAddStudents = async () => {
    if (!selectedBatch || selectedStudentIds.length === 0) return;
    await api.professor.addStudentsToBatch(selectedBatch.id, selectedStudentIds);
    setIsAssignOpen(false);
    await openBatchDetail(selectedBatch);
    await loadBatches();
  };

  const handleRemoveStudent = async (studentId: string) => {
    if (!selectedBatch) return;
    await api.professor.removeStudentFromBatch(selectedBatch.id, studentId);
    await openBatchDetail(selectedBatch);
    await loadBatches();
  };

  const existingIds = new Set((batchDetail?.students || []).map((s: any) => s.id));
  const filteredAvailableStudents = allStudents.filter((s) => {
    if (existingIds.has(s.id)) return false;
    if (!studentSearch.trim()) return true;
    const q = studentSearch.toLowerCase();
    return (
      s.name?.toLowerCase().includes(q) ||
      s.register_number?.toLowerCase().includes(q) ||
      s.department?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-8">
      {/* Filters & Create Action */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batches by name or department..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {(['active', 'archived', 'all'] as const).map((st) => (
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
          <button
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 shadow-sm flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create Batch
          </button>
        </div>
      </div>

      {/* Batch Comparison Chart */}
      {batches.length > 0 && (
        <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Batch Performance Comparison (Assigned Problem Completion %)</h2>
              <p className="text-xs text-slate-500">Based strictly on professor-assigned coding problems</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={batches}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(val: any, name: any) => (name === 'Avg Completion %' ? `${val}%` : val)} />
                <Bar dataKey="avg_completion_pct" name="Avg Completion %" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Batch Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-slate-400">Loading batches...</div>
        ) : batches.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 rounded-2xl bg-white/90 border border-slate-200">
            No batches found. Create your first batch (e.g., "IT – 2nd Year A").
          </div>
        ) : (
          batches.map((b) => (
            <div
              key={b.id}
              onClick={() => openBatchDetail(b)}
              className={`rounded-2xl bg-white/90 border shadow-sm p-5 cursor-pointer transition hover:shadow-md ${
                selectedBatch?.id === b.id ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 text-purple-700">
                    {b.department} • {b.academic_year}{b.section ? ` (${b.section})` : ''}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1.5">{b.name}</h3>
                </div>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => openEditModal(b)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" title="Edit">
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => handleArchiveOrDelete(b.id, false)} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600" title="Archive">
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => handleArchiveOrDelete(b.id, true)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {b.description && <p className="text-xs text-slate-500 mt-1 line-clamp-2">{b.description}</p>}
              <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-100 text-center">
                <div>
                  <div className="text-sm font-bold text-slate-900">{b.student_count ?? 0}</div>
                  <div className="text-[10px] text-slate-500">Students</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-blue-600">{b.assigned_problems_count ?? 0}</div>
                  <div className="text-[10px] text-slate-500">Assigned</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-emerald-600">{b.completed_problems_count ?? 0}</div>
                  <div className="text-[10px] text-slate-500">Completed</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-purple-600">{b.avg_completion_pct ?? 0}%</div>
                  <div className="text-[10px] text-slate-500">Avg Comp.</div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Selected Batch Detail */}
      {selectedBatch && batchDetail && (
        <div className="rounded-2xl bg-white/95 border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{batchDetail.batch.name} — Roster</h2>
              <p className="text-xs text-slate-500">
                {batchDetail.summary.student_count} students • {batchDetail.summary.assigned_problems_count} assigned problems • {batchDetail.summary.completed_problems_count} completed • {batchDetail.summary.pending_problems_count} pending • Avg {batchDetail.summary.avg_completion_pct}%
              </p>
            </div>
            <button
              onClick={openBulkAssign}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Assign Students
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <th className="py-2 px-3">Student</th>
                  <th className="py-2 px-3">Register #</th>
                  <th className="py-2 px-3 text-right">Assigned</th>
                  <th className="py-2 px-3 text-right">Completed</th>
                  <th className="py-2 px-3 text-right">Pending</th>
                  <th className="py-2 px-3 text-right">Completion %</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batchDetail.students.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                      No students in this batch yet. Click "Assign Students" to add students.
                    </td>
                  </tr>
                ) : (
                  batchDetail.students.map((st: any) => (
                    <tr key={st.id}>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{st.name}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500">{st.register_number || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-slate-700">{st.assigned_problems_count ?? 0}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-600">{st.completed_problems_count ?? 0}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-amber-600">{st.pending_problems_count ?? 0}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-purple-600">{st.completion_pct ?? 0}%</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => handleRemoveStudent(st.id)}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create/Edit Batch Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSaveBatch} className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingBatch ? 'Edit Batch' : 'Create Batch'}</h3>
              <button type="button" onClick={() => setIsFormOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Batch Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., IT – 2nd Year A"
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Department *</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder="e.g., IT, CSE"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Academic Year *</label>
                  <input
                    required
                    value={form.academic_year}
                    onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                    placeholder="e.g., 2nd Year"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Section</label>
                <input
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  placeholder="e.g., A"
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional cohort description..."
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700">
                {saving ? 'Saving...' : 'Save Batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Assign Students Modal */}
      {isAssignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Assign Students to {selectedBatch?.name}</h3>
              <button onClick={() => setIsAssignOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Filter students by name, register #, or department..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {filteredAvailableStudents.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No unassigned students match.</div>
              ) : (
                filteredAvailableStudents.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  return (
                    <label key={s.id} className="flex items-center justify-between p-3 hover:bg-slate-50 cursor-pointer">
                      <div>
                        <div className="text-sm font-medium text-slate-900">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.register_number || s.email} • {s.department || 'General'}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedStudentIds((prev) =>
                            checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                          )
                        }
                        className="w-4 h-4 accent-blue-600"
                      />
                    </label>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">{selectedStudentIds.length} selected</span>
              <div className="flex gap-2">
                <button onClick={() => setIsAssignOpen(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700">
                  Cancel
                </button>
                <button
                  disabled={selectedStudentIds.length === 0}
                  onClick={handleBulkAddStudents}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 disabled:opacity-40 flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Add Selected
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
