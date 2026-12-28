import React, { useEffect, useState } from 'react';
import { ShieldAlert, Download } from 'lucide-react';
import { api } from '../../services/api';

export const AdminSecurityAuditPage: React.FC = () => {
  const [events, setEvents] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.phase7.listSecurityEvents(), api.phase7.searchAuditLogs()])
      .then(([ev, au]) => {
        setEvents(ev || []);
        setLogs(au || []);
      })
      .catch((err: any) => setError(err?.message || 'Unable to load security and audit data.'));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-[var(--accent)]" />
          <h1 className="text-lg font-bold text-[var(--text)]">Security Events & Audit Logs</h1>
        </div>
        <a
          href="/api/admin/audit-logs/export"
          className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs text-[var(--text)]"
        >
          <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
          Export Audit CSV
        </a>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
          <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Security Events</h2>
          {events.length === 0 ? (
            <div className="text-xs text-[var(--muted)]">No security events recorded.</div>
          ) : (
            events.map((e) => (
              <div key={e.id} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                <div className="flex justify-between font-mono">
                  <span className="text-amber-400 font-semibold">{e.event_type}</span>
                  <span className="text-[var(--muted)]">{e.severity}</span>
                </div>
                <div className="text-[11px] text-[var(--muted)] mt-0.5">{new Date(e.created_at).toLocaleString()}</div>
              </div>
            ))
          )}
        </div>

        <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
          <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Administrative Audit Trail</h2>
          {logs.length === 0 ? (
            <div className="text-xs text-[var(--muted)]">No audit logs recorded.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                <div className="flex justify-between font-mono">
                  <span className="text-[var(--text)] font-semibold">{l.action}</span>
                  <span className="text-emerald-400">{l.outcome || 'success'}</span>
                </div>
                {l.reason && <div className="text-[11px] text-[var(--muted)] mt-0.5">Reason: {l.reason}</div>}
                <div className="text-[10px] text-[var(--muted)] mt-0.5">{new Date(l.created_at).toLocaleString()}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
