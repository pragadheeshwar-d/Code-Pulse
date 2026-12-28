import React from 'react';
import { RefreshCw } from 'lucide-react';
import { PlatformCard } from '../components/PlatformCard';
import { PlatformCardData, PlatformType } from '../types';
import type { SyncEligibility, SyncJobStatusResponse } from '../services/api';

interface PlatformsPageProps {
  platforms: PlatformCardData[];
  onConnect: (platform: PlatformType) => void;
  onManage: (platform: PlatformType) => void;
  onSyncAll?: () => void;
  isSyncing?: boolean;
  syncEligibility?: SyncEligibility | null;
  activeSyncJob?: SyncJobStatusResponse | null;
}

export const PlatformsPage: React.FC<PlatformsPageProps> = ({
  platforms,
  onConnect,
  onManage,
  onSyncAll,
  isSyncing = false,
  syncEligibility,
  activeSyncJob
}) => {
  const connectedCount = platforms.filter(p => p.connected).length;
  const syncDisabled = isSyncing || Boolean(syncEligibility && !syncEligibility.eligible);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Sub-header / Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold text-[var(--text)] uppercase tracking-wider font-mono">
            CONNECTED PLATFORMS
          </h2>
          <span className="text-xs text-[var(--accent)] font-mono font-semibold">
            ({connectedCount} / {platforms.length} Linked)
          </span>
        </div>

        {syncEligibility && (
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[var(--muted)]">
            {syncEligibility.dailyQuotaLimit > 0 && (
              <span>
                Quota: <strong className="text-[var(--text)]">{syncEligibility.remainingDailyQuota}</strong> of {syncEligibility.dailyQuotaLimit} today
              </span>
            )}
            {syncEligibility.lastSuccessfulSyncAt && (
              <span>
                Last sync: <strong className="text-[var(--text)]">{new Date(syncEligibility.lastSuccessfulSyncAt).toLocaleString()}</strong>
              </span>
            )}
            {syncEligibility.nextEligibleAt && !syncEligibility.eligible && (
              <span>
                Next eligible: <strong className="text-[var(--accent)]">{new Date(syncEligibility.nextEligibleAt).toLocaleTimeString()}</strong>
              </span>
            )}
            {onSyncAll && (
              <button
                onClick={onSyncAll}
                disabled={syncDisabled}
                className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[var(--accent)]/35 text-[var(--text)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`w-3 h-3 text-[var(--accent)] ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {activeSyncJob && activeSyncJob.status !== 'completed' && (
        <div className="glass-card rounded-2xl p-3.5 border border-[var(--border)] text-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text)]">
              Sync Progress:{' '}
              <span className="uppercase font-mono text-[var(--accent)]">
                {activeSyncJob.status.replace('_', ' ')}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {Object.entries(activeSyncJob.platforms || {}).map(([plat, st]) => (
              <div key={plat} className="px-2.5 py-2 rounded-xl bg-[var(--surface-solid)] border border-[var(--border-subtle)]">
                <div className="capitalize font-semibold text-[var(--text)]">{plat}</div>
                <div className={`font-mono text-[11px] mt-0.5 ${st === 'completed' ? 'text-[var(--success)]' : st === 'failed' ? 'text-[var(--danger)]' : 'text-[var(--accent)]'}`}>
                  {st}
                </div>
                {activeSyncJob.platformErrors?.[plat] && (
                  <div className="text-[10px] text-[var(--danger)] truncate mt-0.5" title={activeSyncJob.platformErrors[plat] || ''}>
                    {activeSyncJob.platformErrors[plat]}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grid of Platform Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {platforms.map((p, idx) => (
          <PlatformCard
            key={p.platform}
            data={p}
            onConnect={onConnect}
            onManage={onManage}
            floatIndex={((idx % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6}
          />
        ))}
      </div>
    </div>
  );
};
