import React, { useEffect, useState } from 'react';
import { Settings, Building2, Save, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorSettingsPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({
    name: '',
    employee_id: '',
    department: '',
    designation: '',
    phone: '',
    bio: ''
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.professor.getSettings().then((res) => {
      setData(res);
      setForm({
        name: res?.user?.name || '',
        employee_id: res?.professor_profile?.employee_id || '',
        department: res?.professor_profile?.department || '',
        designation: res?.professor_profile?.designation || '',
        phone: res?.professor_profile?.phone || '',
        bio: res?.professor_profile?.bio || ''
      });
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await api.professor.updateSettings(form);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-blue-600" />
          Professor Settings
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your faculty profile and view your assigned institutional affiliation.
        </p>
      </div>

      {data?.institution && (
        <div className="rounded-2xl bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase text-blue-700">Assigned Institution</div>
            <div className="text-base font-bold text-slate-900">{data.institution.name} ({data.institution.code})</div>
            <div className="text-xs text-slate-600">
              {[data.institution.city, data.institution.state, data.institution.country].filter(Boolean).join(', ') || 'Active Institution'}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700">Full Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Employee / Faculty ID</label>
            <input value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Department</label>
            <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="e.g., Information Technology" className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">Designation</label>
            <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="e.g., Assistant Professor" className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-700">Bio / Academic Focus</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {saved ? (
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> Settings saved
            </span>
          ) : <span />}
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};
