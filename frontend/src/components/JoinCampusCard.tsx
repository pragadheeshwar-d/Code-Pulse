import React, { useEffect, useState, useCallback } from 'react';
import { GraduationCap, KeyRound, Mail, CheckCircle2, Clock, XCircle, LogOut, AlertCircle } from 'lucide-react';
import { api } from '../services/api';

interface JoinCampusCardProps {
  onMembershipChanged?: () => void;
}

export const JoinCampusCard: React.FC<JoinCampusCardProps> = ({ onMembershipChanged }) => {
  const [statusData, setStatusData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [validatedInst, setValidatedInst] = useState<any>(null);
  const [joinMethod, setJoinMethod] = useState<'join_code' | 'verified_email'>('join_code');
  const [form, setForm] = useState({
    register_number: '',
    department: '',
    academic_year: '',
    section: ''
  });
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.enrollment.getStatus();
      setStatusData(data);
    } catch (err: any) {
      console.error('Enrollment status error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleValidateCode = async () => {
    setError(null);
    setSuccessMsg(null);
    setValidatedInst(null);
    try {
      const res = await api.enrollment.validateCode(joinCode);
      setValidatedInst(res.institution);
      setJoinMethod('join_code');
    } catch (err: any) {
      setError(err?.message || 'Invalid join code');
    }
  };

  const handleSubmitEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await api.enrollment.requestEnrollment({
        join_method: joinMethod,
        join_code: joinMethod === 'join_code' ? joinCode : undefined,
        institution_id: joinMethod === 'verified_email' ? statusData?.verified_email_match?.institution?.id : validatedInst?.id,
        register_number: form.register_number,
        department: form.department,
        academic_year: form.academic_year,
        section: form.section || undefined
      });
      const instName =
        res.institution?.name ||
        validatedInst?.name ||
        statusData?.verified_email_match?.institution?.name ||
        'the institution';
      setSuccessMsg(
        res.enrolled
          ? `Successfully enrolled in ${instName}! Refreshing campus workspace...`
          : `Enrollment request submitted to ${instName} (awaiting approval).`
      );
      setValidatedInst(null);
      setJoinCode('');
      await loadStatus();
      if (res.enrolled && onMembershipChanged) onMembershipChanged();
    } catch (err: any) {
      setError(err?.message || 'Enrollment request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = async () => {
    if (!confirm('Leave this institution? Your personal coding stats, solved problems, and public profile will remain intact.')) return;
    setError(null);
    try {
      await api.enrollment.leaveInstitution();
      await loadStatus();
      if (onMembershipChanged) onMembershipChanged();
    } catch (err: any) {
      setError(err?.message || 'Unable to leave institution');
    }
  };

  const handleCancelRequest = async (id: string) => {
    await api.enrollment.cancelRequest(id);
    await loadStatus();
  };

  if (loading) {
    return <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--muted)]">Loading campus enrollment status...</div>;
  }

  const active = statusData?.active_membership;
  const emailMatch = statusData?.verified_email_match;
  const requests = statusData?.join_requests || [];

  return (
    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[var(--accent)]" />
            Campus & Institution Membership
          </h3>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Connect to your college to unlock Campus Dashboard, Assignments, and Campus Leaderboard. Personal stats stay yours forever.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {active ? (
        <div className="p-4 rounded-xl bg-[var(--surface-solid)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 uppercase">Enrolled</span>
              <span className="text-xs font-mono text-[var(--muted)]">{active.institution_code}</span>
            </div>
            <div className="text-sm font-bold text-[var(--text)] mt-1">{active.institution_name}</div>
            <div className="text-xs text-[var(--muted)] mt-0.5">
              Reg #: <strong>{active.register_number || '—'}</strong> • {active.department || '—'} • {active.academic_year || '—'} {active.section ? `• Sec ${active.section}` : ''}
            </div>
          </div>
          {active.role === 'student' && (
            <button
              type="button"
              onClick={handleLeave}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-500 bg-rose-500/10 hover:bg-rose-500/20 flex items-center gap-1.5 self-start sm:self-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Institution
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {emailMatch && !validatedInst && (
            <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-blue-500" />
                  Verified College Email Detected (@{emailMatch.matched_domain})
                </div>
                <div className="text-[var(--muted)] mt-0.5">
                  Eligible to join <strong>{emailMatch.institution.name}</strong> ({emailMatch.institution.code}).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setJoinMethod('verified_email');
                  setValidatedInst(emailMatch.institution);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white shrink-0"
              >
                Join {emailMatch.institution.code}
              </button>
            </div>
          )}

          {/* Join Code Lookup */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter Institution Join Code (e.g. KCE-7F9A2B)"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] text-sm text-[var(--text)] uppercase"
              />
            </div>
            <button
              type="button"
              onClick={handleValidateCode}
              disabled={!joinCode.trim()}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white disabled:opacity-40"
            >
              Validate Code
            </button>
          </div>

          {validatedInst && (
            <form onSubmit={handleSubmitEnrollment} className="p-4 rounded-xl bg-[var(--surface-solid)] border border-[var(--border)] space-y-3">
              <div className="text-xs font-bold text-[var(--text)]">
                Joining: {validatedInst.name} ({validatedInst.code})
                <span className="ml-2 text-[11px] font-normal text-[var(--muted)]">
                  ({validatedInst.enrollment_mode === 'auto' || joinMethod === 'verified_email' ? 'Instant enrollment' : 'Requires professor/admin approval'})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={form.register_number}
                  onChange={(e) => setForm({ ...form, register_number: e.target.value })}
                  placeholder="Register Number *"
                  className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] text-xs text-[var(--text)]"
                />
                <input
                  required
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="Department (e.g. IT, CSE) *"
                  className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] text-xs text-[var(--text)]"
                />
                <input
                  required
                  value={form.academic_year}
                  onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                  placeholder="Academic Year (e.g. 2nd Year) *"
                  className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] text-xs text-[var(--text)]"
                />
                <input
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  placeholder="Section (e.g. A)"
                  className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] text-xs text-[var(--text)]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setValidatedInst(null)} className="px-3 py-1.5 rounded-lg text-xs text-[var(--muted)]">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-white">
                  {submitting ? 'Submitting...' : 'Submit Enrollment'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Join Request History */}
      {requests.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--muted)]">Enrollment Requests</div>
          {requests.map((r: any) => (
            <div key={r.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--surface-solid)] text-xs">
              <div>
                <span className="font-semibold text-[var(--text)]">{r.institution_name}</span>
                <span className="text-[var(--muted)] ml-2">Reg: {r.register_number} • {r.department}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold capitalize ${
                  r.status === 'approved' ? 'bg-emerald-500/15 text-emerald-500'
                  : r.status === 'rejected' ? 'bg-rose-500/15 text-rose-500'
                  : r.status === 'pending' ? 'bg-amber-500/15 text-amber-500'
                  : 'bg-slate-500/15 text-[var(--muted)]'
                }`}>
                  {r.status === 'pending' && <Clock className="w-3 h-3" />}
                  {r.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                  {r.status === 'rejected' && <XCircle className="w-3 h-3" />}
                  {r.status}
                </span>
                {r.status === 'pending' && (
                  <button type="button" onClick={() => handleCancelRequest(r.id)} className="text-rose-500 hover:underline">
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
