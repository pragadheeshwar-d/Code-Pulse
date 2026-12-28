import React, { useEffect, useState, useCallback } from 'react';
import { Server, RefreshCw, Activity } from 'lucide-react';
import { api } from '../../services/api';

export const AdminOperationsPage: React.FC = () => {
  const [jobs, setJobs] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [infra, setInfra] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [j, i, inf] = await Promise.all([
        api.phase7.listSyncJobs(),
        api.phase7.getIntegrationsStatus(),
        api.phase7.getInfrastructureServers()
      ]);
      setJobs(j.jobs || []);
      setIntegrations(i || []);
      setInfra(inf);
    } catch (err: any) {
      setError(err?.message || 'Unable to load operations telemetry.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecover = async (jobId: string) => {
    try {
      await api.phase7.recoverSyncJob(jobId, 'Admin recovery');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Recovery failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Server className="w-5 h-5 text-[var(--accent)]" />
          <h1 className="text-lg font-bold text-[var(--text)]">Operations, Sync & Infrastructure</h1>
        </div>
        <button type="button" onClick={() => load()} className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs text-[var(--text)]">
          <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" /> Refresh
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      {infra && (
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 border border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[var(--text)]">
                Gateway Coordinator: {infra.gatewayConnected ? 'CONNECTED' : 'LOCAL / MANUAL MODE'}
              </div>
              <div className="text-[11px] text-[var(--muted)] font-mono">
                Automation: {infra.capabilities?.automationMode || 'manual'}
                {infra.coordinator ? ` • Epoch #${infra.coordinator.routingEpoch} • Active: ${infra.coordinator.activeServer}` : ''}
                {infra.coordinator?.sharedDbDegraded ? ' • SHARED_DB_DEGRADED' : ''}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {(['pause', 'resume', 'rotate'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  disabled={!infra.gatewayConnected}
                  title={!infra.gatewayConnected ? 'Requires live gateway coordinator configuration' : `Request ${act}`}
                  onClick={async () => {
                    try {
                      await api.phase7.controlRotation(act, `Admin UI ${act}`);
                      await load();
                    } catch (err: any) {
                      setError(err?.message || `Action ${act} failed.`);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border)] text-[11px] capitalize disabled:opacity-40"
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(infra.servers || []).map((s: any) => (
              <div key={s.serverId} className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-sm text-[var(--text)]">{s.serverId}</span>
                  <span className={`text-[11px] font-mono ${s.health === 'HEALTHY' || s.health === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-400'}`}>{s.health}</span>
                </div>
                <div className="text-xs text-[var(--muted)]">{s.role}</div>
                {s.note && <div className="text-[11px] text-[var(--muted)]">{s.note}</div>}
              </div>
            ))}
          </div>

          {infra.coordinator?.transitionHistory?.length > 0 && (
            <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
              <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Coordinator Transition History</h2>
              <div className="space-y-1.5 text-xs">
                {infra.coordinator.transitionHistory.slice(0, 10).map((t: any) => (
                  <div key={`${t.epoch}-${t.timestamp}`} className="flex flex-wrap justify-between gap-2 p-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] font-mono text-[11px]">
                    <span>Epoch #{t.epoch}: {t.fromServer || 'INIT'} → {t.toServer || 'NONE'} ({t.trigger})</span>
                    <span className="text-[var(--muted)]">{t.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-3">
        <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)] flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5" /> Six-Platform Integrations & Evidence Capability
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {integrations.map((p) => (
            <div key={p.platform} className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs space-y-1">
              <div className="flex justify-between font-semibold">
                <span className="capitalize text-[var(--text)]">{p.platform}</span>
                <span className="font-mono text-[var(--accent)]">{p.status}</span>
              </div>
              <div className="text-[11px] text-[var(--muted)]">Verified accounts: {p.verified_accounts}</div>
              <div className="text-[10px] font-mono text-[var(--muted)]">{p.evidence_capability}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-3">
        <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Recent Sync Jobs</h2>
        {jobs.length === 0 ? (
          <div className="text-xs text-[var(--muted)]">No synchronization jobs recorded.</div>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => (
              <div key={j.id} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[var(--text)]">{j.id}</span>
                  <span className="ml-2 font-mono text-[var(--accent)]">{j.status}</span>
                </div>
                {j.status !== 'completed' && (
                  <button type="button" onClick={() => handleRecover(j.id)} className="px-2.5 py-1 rounded border border-[var(--border)] text-[11px] text-[var(--text)]">
                    Recover
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
