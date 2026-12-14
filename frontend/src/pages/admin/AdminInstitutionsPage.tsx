import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2,
  Plus,
  UserPlus,
  ShieldAlert,
  Users,
  Code2,
  X,
  Search,
  History,
  KeyRound,
  Copy
} from 'lucide-react';
import { api } from '../../services/api';

export const AdminInstitutionsPage: React.FC = () => {
  const [institutions, setInstitutions] = useState<any[]>([]);
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [instDetail, setInstDetail] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Create/Edit Institution Modal
  const [isInstModalOpen, setIsInstModalOpen] = useState(false);
  const [editingInst, setEditingInst] = useState<any>(null);
  const [instForm, setInstForm] = useState({ name: '', code: '', domain: '', city: '', state: '', country: '' });

  // Assign Professor / Student
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userResults, setUserResults] = useState<any[]>([]);
  const [profMeta, setProfMeta] = useState({ employee_id: '', department: '', designation: 'Professor' });
  const [studentMeta, setStudentMeta] = useState({ register_number: '', department: '', academic_year: '', section: '' });
  const [generatedJoinCode, setGeneratedJoinCode] = useState<string | null>(null);
  const [policyForm, setPolicyForm] = useState({ enrollment_mode: 'approval_required', verified_email_domains: '', enrollment_enabled: true });

  const loadInstitutions = useCallback(async () => {
    setLoading(true);
    try {
      const [list, logs] = await Promise.all([
        api.admin.listInstitutions(),
        api.admin.getAuditLogs()
      ]);
      setInstitutions(list || []);
      setAuditLogs(logs || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInstitutions();
  }, [loadInstitutions]);

  const openDetail = async (id: string) => {
    setSelectedInstId(id);
    setGeneratedJoinCode(null);
    const detail = await api.admin.getInstitutionDetail(id);
    setInstDetail(detail);
    let domainsStr = '';
    try {
      const parsed = JSON.parse(detail?.institution?.verified_email_domains || '[]');
      if (Array.isArray(parsed)) domainsStr = parsed.join(', ');
    } catch {
      domainsStr = detail?.institution?.verified_email_domains || '';
    }
    setPolicyForm({
      enrollment_mode: detail?.institution?.enrollment_mode || 'approval_required',
      verified_email_domains: domainsStr,
      enrollment_enabled: detail?.institution?.enrollment_enabled !== 0
    });
  };

  useEffect(() => {
    if (!userSearchQuery.trim()) {
      setUserResults([]);
      return;
    }
    const t = setTimeout(() => {
      api.admin.searchUsers(userSearchQuery).then(setUserResults).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [userSearchQuery]);

  const handleSaveInst = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingInst) {
        await api.admin.updateInstitution(editingInst.id, instForm);
      } else {
        await api.admin.createInstitution(instForm);
      }
      setIsInstModalOpen(false);
      await loadInstitutions();
      if (selectedInstId) await openDetail(selectedInstId);
    } catch (err: any) {
      alert(err?.message || 'Failed to save institution');
    }
  };

  const handlePromoteToProfessor = async (userId: string) => {
    if (!selectedInstId) return;
    try {
      await api.admin.assignProfessor(selectedInstId, { user_id: userId, ...profMeta });
      await openDetail(selectedInstId);
      await loadInstitutions();
    } catch (err: any) {
      alert(err?.message || 'Failed to assign professor');
    }
  };

  const handleAssignStudent = async (userId: string) => {
    if (!selectedInstId) return;
    try {
      await api.admin.assignStudent(selectedInstId, { user_id: userId, ...studentMeta });
      await openDetail(selectedInstId);
      await loadInstitutions();
    } catch (err: any) {
      alert(err?.message || 'Failed to assign student');
    }
  };

  const handleRevokeProfessor = async (userId: string) => {
    if (!selectedInstId) return;
    if (!confirm('Revoke Professor privileges for this user?')) return;
    await api.admin.revokeProfessor(selectedInstId, userId);
    await openDetail(selectedInstId);
    await loadInstitutions();
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-purple-100 text-purple-700">
            Super Admin Control Plane
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-blue-600" />
            Institution & Role Management
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create institutions, assign or revoke Professor privileges, and audit platform-wide activity.
          </p>
        </div>
        <button
          onClick={() => {
            setEditingInst(null);
            setInstForm({ name: '', code: '', domain: '', city: '', state: '', country: '' });
            setIsInstModalOpen(true);
          }}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          New Institution
        </button>
      </div>

      {/* Institutions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-slate-400">Loading institutions...</div>
        ) : institutions.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 rounded-2xl bg-white/90 border border-slate-200">
            No institutions created yet.
          </div>
        ) : (
          institutions.map((inst) => (
            <div
              key={inst.id}
              onClick={() => openDetail(inst.id)}
              className={`rounded-2xl bg-white/90 border p-5 cursor-pointer transition hover:shadow-md ${
                selectedInstId === inst.id ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700">{inst.code}</span>
                  <h3 className="text-base font-bold text-slate-900 mt-1.5">{inst.name}</h3>
                  <p className="text-xs text-slate-500">{[inst.city, inst.state, inst.country].filter(Boolean).join(', ') || 'Active'}</p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingInst(inst);
                    setInstForm({
                      name: inst.name || '',
                      code: inst.code || '',
                      domain: inst.domain || '',
                      city: inst.city || '',
                      state: inst.state || '',
                      country: inst.country || ''
                    });
                    setIsInstModalOpen(true);
                  }}
                  className="text-xs text-blue-600 hover:underline"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-center">
                <div>
                  <div className="text-sm font-bold text-slate-900">{inst.student_count}</div>
                  <div className="text-[10px] text-slate-500">Students</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-purple-600">{inst.professor_count}</div>
                  <div className="text-[10px] text-slate-500">Professors</div>
                </div>
                <div>
                  <div className="text-sm font-bold text-blue-600">{inst.total_problems_solved}</div>
                  <div className="text-[10px] text-slate-500">Solved</div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Selected Institution Detail */}
      {selectedInstId && instDetail && (
        <div className="rounded-2xl bg-white/95 border border-slate-200 shadow-sm p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{instDetail.institution.name} ({instDetail.institution.code})</h2>
              <p className="text-xs text-slate-500">
                {instDetail.stats.professor_count} Professors • {instDetail.stats.student_count} Students • {instDetail.stats.batch_count} Batches
              </p>
            </div>
          </div>

          {/* Self-Service Enrollment Policy & Join Code */}
          <div className="rounded-xl bg-blue-50/60 border border-blue-200/80 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase text-blue-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-blue-600" />
                Self-Service Enrollment & Join Code
              </h3>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.admin.generateJoinCode(selectedInstId, 90);
                  setGeneratedJoinCode(res.join_code);
                  await openDetail(selectedInstId);
                  setGeneratedJoinCode(res.join_code);
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                {instDetail.institution.join_code_hint ? 'Regenerate Join Code' : 'Generate Join Code'}
              </button>
            </div>

            {generatedJoinCode && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-emerald-900">New Join Code (shown once): </span>
                  <code className="px-2 py-0.5 rounded bg-white border border-emerald-200 font-bold text-emerald-700">{generatedJoinCode}</code>
                </div>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(generatedJoinCode)}
                  className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" /> Copy
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Enrollment Mode</label>
                <select
                  value={policyForm.enrollment_mode}
                  onChange={(e) => setPolicyForm({ ...policyForm, enrollment_mode: e.target.value })}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="approval_required">Approval Required</option>
                  <option value="auto">Automatic Enrollment</option>
                  <option value="invite_only">Invite Only</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Verified Email Domains (comma-separated)</label>
                <input
                  value={policyForm.verified_email_domains}
                  onChange={(e) => setPolicyForm({ ...policyForm, verified_email_domains: e.target.value })}
                  placeholder="e.g. kce.ac.in"
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Code Hint: <strong>{instDetail.institution.join_code_hint || 'None'}</strong>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await api.admin.updateInstitution(selectedInstId, policyForm);
                    await openDetail(selectedInstId);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Save Policy
                </button>
              </div>
            </div>
          </div>

          {/* Search Existing Users to Assign/Promote */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-600" />
              Assign Existing User as Professor or Student
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Search existing CodePulse users by name, email, or username..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              />
            </div>

            {userResults.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {userResults.map((u) => (
                  <div key={u.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{u.name} <span className="text-slate-400">({u.role})</span></div>
                      <div className="text-slate-500">{u.email} {u.institution_name ? `• Currently: ${u.institution_name}` : ''}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handlePromoteToProfessor(u.id)}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700"
                      >
                        Make Professor
                      </button>
                      <button
                        onClick={() => handleAssignStudent(u.id)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
                      >
                        Add as Student
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Professors List */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Assigned Professors</h3>
            <div className="space-y-2">
              {instDetail.professors.length === 0 ? (
                <p className="text-xs text-slate-400">No professors assigned yet.</p>
              ) : (
                instDetail.professors.map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="text-slate-500">{p.email} • {p.designation || 'Professor'} • Status: {p.membership_status}</div>
                    </div>
                    {p.membership_status === 'active' && (
                      <button
                        onClick={() => handleRevokeProfessor(p.id)}
                        className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 flex items-center gap-1"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Revoke Access
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Logs */}
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <History className="w-4 h-4 text-purple-600" />
          Recent Administrative Audit Logs
        </h2>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-400">No audit events recorded yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{log.action}</span>
                  <span className="text-slate-500 ml-2">by {log.actor_name || log.actor_id} ({log.actor_role})</span>
                </div>
                <span className="text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Create/Edit Institution Modal */}
      {isInstModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <form onSubmit={handleSaveInst} className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingInst ? 'Edit Institution' : 'Create Institution'}</h3>
              <button type="button" onClick={() => setIsInstModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Institution Name *</label>
                <input required value={instForm.name} onChange={(e) => setInstForm({ ...instForm, name: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Institution Code *</label>
                <input required value={instForm.code} onChange={(e) => setInstForm({ ...instForm, code: e.target.value })} placeholder="e.g., MITCOE" className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm uppercase" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700">City</label>
                  <input value={instForm.city} onChange={(e) => setInstForm({ ...instForm, city: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Country</label>
                  <input value={instForm.country} onChange={(e) => setInstForm({ ...instForm, country: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsInstModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
