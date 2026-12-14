import React, { useEffect, useState, useCallback } from 'react';
import { Activity, RefreshCw, CheckCircle2, AlertTriangle, Database, Clock } from 'lucide-react';
import { api } from '../../services/api';

export const AdminSystemHealthPage: React.FC = () => {
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [syncingPlatform, setSyncingPlatform] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.admin.getSystemHealth();
      setHealth(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const handleTriggerSync = async (platform: string) => {
    setSyncingPlatform(platform);
    try {
      const res = await api.admin.triggerCatalogSync(platform);
      if (res?.health) setHealth(res.health);
      else await loadHealth();
    } catch (err: any) {
      alert(err?.message || 'Catalog sync failed');
    } finally {
      setSyncingPlatform(null);
    }
  };

  if (loading && !health) {
    return <div className="py-16 text-center text-slate-400">Loading System Health...</div>;
  }

  const cat = health?.catalog || {};
  const plat = health?.platform || {};

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-purple-100 text-purple-700">
            Super Admin Infrastructure
          </span>
          <span className="text-xs text-slate-600">
            Automated catalog sync: <strong>{cat.cron_schedule || 'Every 12 hours'}</strong>
          </span>
        </div>
        <button
          onClick={() => handleTriggerSync('all')}
          disabled={!!syncingPlatform}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${syncingPlatform === 'all' ? 'animate-spin' : ''}`} />
          {syncingPlatform === 'all' ? 'Syncing All...' : 'Sync All Platforms'}
        </button>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Total Catalog Problems</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{(cat.total_problems || 0).toLocaleString()}</div>
          <div className="text-[11px] text-emerald-600">{(cat.free_problems || 0).toLocaleString()} free problems</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Successful Syncs</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{cat.success_sync_count || 0}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Failed Syncs</div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{cat.failed_sync_count || 0}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Total Users / Enrolled</div>
          <div className="text-2xl font-bold text-blue-600 mt-1">{plat.total_users || 0}</div>
          <div className="text-[11px] text-slate-500">{plat.total_enrolled_students || 0} campus students</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Institutions / Professors</div>
          <div className="text-2xl font-bold text-purple-600 mt-1">{plat.total_institutions || 0}</div>
          <div className="text-[11px] text-slate-500">{plat.total_professors || 0} active professors</div>
        </div>
      </div>

      {/* Platform Sync States */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Database className="w-4 h-4 text-blue-600" />
          Platform Catalog Status
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(cat.by_platform || []).map((bp: any) => {
            const st = (cat.sync_states || []).find((s: any) => s.platform === bp.platform);
            return (
              <div key={bp.platform} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold capitalize text-slate-900">{bp.platform}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                    st?.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : st?.status === 'failed'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-blue-50 text-blue-700'
                  }`}>
                    {st?.status || 'ready'}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  Indexed: <strong>{bp.total.toLocaleString()}</strong> ({bp.free_count.toLocaleString()} free)
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Last sync: {st?.last_synced_at ? new Date(st.last_synced_at).toLocaleString() : 'Never'}
                </div>
                {st?.last_error && (
                  <div className="text-[11px] text-rose-600 bg-rose-50 p-2 rounded-lg truncate" title={st.last_error}>
                    {st.last_error}
                  </div>
                )}
                {['leetcode', 'atcoder', 'codeforces', 'geeksforgeeks', 'codechef'].includes(String(bp.platform).toLowerCase()) ? (
                  <button
                    onClick={() => handleTriggerSync(bp.platform)}
                    disabled={!!syncingPlatform}
                    className="w-full py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingPlatform === bp.platform ? 'animate-spin' : ''}`} />
                    {st?.status === 'failed' ? 'Retry Sync' : 'Sync Batch'}
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-400 text-center py-1">Curated static catalog</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Sync Execution Logs */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Recent Catalog Sync Logs</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 px-3">Platform</th>
                <th className="py-2 px-3">Mode</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Upserted</th>
                <th className="py-2 px-3">Started</th>
                <th className="py-2 px-3">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(cat.sync_logs || []).length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">No sync logs recorded yet.</td></tr>
              ) : (
                cat.sync_logs.map((log: any) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-semibold capitalize">{log.platform}</td>
                    <td className="py-2 px-3 capitalize text-slate-500">{log.sync_mode}</td>
                    <td className="py-2 px-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                        log.status === 'failed' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {log.status === 'failed' ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-medium">{log.problems_upserted}</td>
                    <td className="py-2 px-3 text-slate-500">{new Date(log.started_at).toLocaleString()}</td>
                    <td className="py-2 px-3 text-rose-600 max-w-xs truncate">{log.error_message || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
