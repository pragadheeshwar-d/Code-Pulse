import React, { useEffect, useState } from 'react';
import { Shield, Users, Building2, Activity, Database } from 'lucide-react';
import { api } from '../../services/api';

export const AdminDashboardPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.phase7
      .getDashboardSummary()
      .then((res) => { if (active) { setData(res); setError(null); } })
      .catch((err: any) => { if (active) setError(err?.message || 'Unable to load Super Admin dashboard.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading Super Admin overview...</div>;
  if (error || !data) return <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error || 'Unavailable'}</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Shield className="w-5 h-5 text-[var(--accent)]" />
        <h1 className="text-lg font-bold text-[var(--text)]">Super Admin Dashboard</h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Users</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1">{data.users.total}</div>
          <div className="text-[11px] text-[var(--muted)] mt-1">{data.users.active} active • {data.users.professors} professors</div>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Institutions</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1">{data.institutions.active}</div>
          <div className="text-[11px] text-[var(--muted)] mt-1">{data.institutions.suspended} suspended • {data.institutions.archived} archived</div>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Activity className="w-3.5 h-3.5" /> Sync Queue</div>
          <div className="text-2xl font-bold text-[var(--accent)] mt-1">{data.sync.queue_depth}</div>
          <div className="text-[11px] text-[var(--muted)] mt-1">{data.sync.completed_jobs} completed • {data.sync.failed_jobs} failed</div>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)]">
          <div className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Database className="w-3.5 h-3.5" /> Runtime Memory</div>
          <div className="text-2xl font-bold text-[var(--text)] mt-1">{data.runtime.memoryMb?.rss ?? 0} MB</div>
          <div className="text-[11px] text-[var(--muted)] mt-1">Uptime: {data.runtime.uptimeSeconds ?? 0}s</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
          <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Recent Security Events</h2>
          {(data.recent_security_events || []).length === 0 ? (
            <div className="text-xs text-[var(--muted)]">No recent security events recorded.</div>
          ) : (
            data.recent_security_events.map((s: any) => (
              <div key={s.id} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs flex justify-between">
                <span className="font-mono font-semibold text-amber-400">{s.event_type}</span>
                <span className="text-[var(--muted)]">{new Date(s.created_at).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
          <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Recent Audit Actions</h2>
          {(data.recent_audit_logs || []).length === 0 ? (
            <div className="text-xs text-[var(--muted)]">No recent audit actions recorded.</div>
          ) : (
            data.recent_audit_logs.map((a: any) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs flex justify-between">
                <span className="font-mono text-[var(--text)]">{a.action}</span>
                <span className="text-[var(--muted)]">{new Date(a.created_at).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
