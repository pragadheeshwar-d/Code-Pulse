import React, { useEffect, useState } from 'react';
import { Sliders } from 'lucide-react';
import { api } from '../../services/api';

export const AdminConfigurationPage: React.FC = () => {
  const [config, setConfig] = useState<any>(null);
  const [bannerText, setBannerText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.phase7
      .getConfiguration()
      .then((res) => {
        setConfig(res);
        const found = (res.editableConfigurations || []).find((c: any) => c.config_key === 'MAINTENANCE_BANNER');
        if (found) setBannerText(found.config_value || '');
      })
      .catch(() => {});
  }, []);

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api.phase7.updateConfiguration('MAINTENANCE_BANNER', bannerText);
      setMsg('Configuration updated and audited.');
    } catch (err: any) {
      setMsg(err?.message || 'Update failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Sliders className="w-5 h-5 text-[var(--accent)]" />
        <h1 className="text-lg font-bold text-[var(--text)]">Platform Configuration</h1>
      </div>

      {config && (
        <div className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
          <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Approved Read-Only Policies</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono">
            {Object.entries(config.approvedReadOnlyPolicies || {}).map(([k, v]) => (
              <div key={k} className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex justify-between">
                <span className="text-[var(--muted)]">{k}</span>
                <span className="text-[var(--accent)] font-semibold">{String(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSaveBanner} className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-3">
        <h2 className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Maintenance Banner (Editable)</h2>
        {msg && <div className="text-xs text-[var(--accent)]">{msg}</div>}
        <input
          type="text"
          value={bannerText}
          onChange={(e) => setBannerText(e.target.value)}
          placeholder="Optional platform-wide notice"
          className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
        />
        <button type="submit" className="liquid-btn px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold">
          Save Configuration
        </button>
      </form>
    </div>
  );
};
