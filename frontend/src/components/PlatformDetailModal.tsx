import React, { useState } from 'react';
import { X, RefreshCw, Trash2, ExternalLink, AlertCircle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { PlatformCardData, PlatformType } from '../types';
import { PlatformIcon } from './PlatformIcon';

interface PlatformDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  platformData: PlatformCardData | null;
  onSync: (platform: any) => Promise<void>;
  onDisconnect: (platform: any) => Promise<void>;
  onVerify?: (platform: PlatformType) => void;
}

export const PlatformDetailModal: React.FC<PlatformDetailModalProps> = ({
  isOpen,
  onClose,
  platformData,
  onSync,
  onDisconnect,
  onVerify
}) => {
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setError(null);
    }
  }, [isOpen, platformData?.platform]);

  if (!isOpen || !platformData) return null;

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      await onSync(platformData.platform);
    } catch (err: any) {
      setError(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm(`Are you sure you want to disconnect ${platformData.platform}?`)) {
      return;
    }
    setDisconnecting(true);
    setError(null);
    try {
      await onDisconnect(platformData.platform);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to disconnect');
    } finally {
      setDisconnecting(false);
    }
  };

  const stats = platformData.stats;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div className="bg-[var(--surface)] border-t sm:border border-[var(--border)] rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-5 sm:p-6 shadow-2xl relative max-h-[92vh] overflow-y-auto touch-scroll safe-bottom">
        {/* Mobile bottom sheet grab handle */}
        <div className="w-12 h-1 bg-[var(--border)] rounded-full mx-auto mb-3 sm:hidden" />

        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-3 right-3 sm:top-5 sm:right-5 p-2 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0">
            <PlatformIcon platform={platformData.platform} className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[var(--text)] capitalize">{platformData.platform}</h3>
            {platformData.profile_url ? (
              <a
                href={platformData.profile_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1 font-mono transition-colors"
              >
                <span>@{platformData.username}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-xs text-[var(--muted)]">@{platformData.username}</span>
            )}
          </div>
        </div>

        {/* Verification Status Banner */}
        {platformData.is_verified ? (
          <div className="mb-4 p-2.5 bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-lg flex items-center justify-between text-xs text-[var(--accent)]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="font-semibold">Ownership Cryptographically Verified</span>
            </div>
            {platformData.verified_at && (
              <span className="text-[10px] text-[var(--muted)] font-mono">
                {new Date(platformData.verified_at).toLocaleDateString()}
              </span>
            )}
          </div>
        ) : (
          <div className="mb-4 p-3 bg-[var(--warm)]/10 border border-[var(--warm)]/30 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[var(--warm)]">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[var(--text)]">Ownership Verification Required</p>
                <p className="text-[11px] text-[var(--muted)]">Telemetry and sync are restricted until you verify ownership of this handle.</p>
              </div>
            </div>
            {onVerify && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onVerify(platformData.platform);
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--on-primary)] font-bold text-xs shrink-0 hover:opacity-90 transition-opacity"
              >
                Verify Now
              </button>
            )}
          </div>
        )}

        {/* Error alert */}
        {error && (
          <div className="mb-4 p-3 bg-[var(--danger)]/10 border border-[var(--danger)]/30 rounded-lg flex items-center gap-2 text-xs text-[var(--danger)]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Partial sync warning */}
        {platformData.data_completeness && platformData.data_completeness.submissions_complete === false && (
          <div className="mb-4 p-2.5 bg-[var(--warm)]/10 border border-[var(--warm)]/30 rounded-lg flex items-center gap-2 text-xs text-[var(--warm)]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Partial history synced due to external API pagination limits. Run sync again to fetch additional records.</span>
          </div>
        )}

        {/* Snapshot Stats */}
        {stats ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 mb-6">
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Total Solved</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--text)] font-mono mt-1">{stats.total_solved}</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Platform Rating</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--text)] font-mono mt-1">
                {stats.rating !== null ? stats.rating : '—'}
              </p>
              {(stats.highest_rating ?? platformData.highest_rating) ? (
                <span className="text-[10px] text-[var(--muted)] font-mono">
                  Max: {stats.highest_rating ?? platformData.highest_rating}
                </span>
              ) : null}
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">
                {platformData.platform === 'atcoder' ? 'Rating Color' : platformData.platform === 'codeforces' ? 'Rank Title' : 'Global Rank'}
              </span>
              <p className="text-sm sm:text-base font-bold text-[var(--text)] font-mono mt-1 capitalize truncate">
                {platformData.platform === 'atcoder'
                  ? (platformData.rating_color || stats.rating_color || 'Unrated')
                  : platformData.platform === 'codeforces'
                  ? (platformData.current_rank || stats.current_rank || 'Unrated')
                  : (stats.rank !== null ? stats.rank : '—')}
              </p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Contests</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--text)] font-mono mt-1">
                {stats.contest_count ?? platformData.contest_count ?? 0}
              </p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Accuracy</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--accent)] font-mono mt-1">
                {stats.accuracy !== null && stats.accuracy !== undefined ? `${stats.accuracy}%` : '—'}
              </p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Current Streak</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--warm)] font-mono mt-1">{stats.current_streak}d</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Max Streak</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--warm)] font-mono mt-1">{stats.longest_streak ?? stats.current_streak}d</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg">
              <span className="text-[11px] text-[var(--muted)]">Active Days</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--text)] font-mono mt-1">{stats.active_days}</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg col-span-2 sm:col-span-1">
              <span className="text-[11px] text-[var(--muted)]">Submissions</span>
              <p className="text-lg sm:text-xl font-bold text-[var(--text)] font-mono mt-1">{stats.total_submissions}</p>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--muted)] mb-6">
            No snapshot data collected yet. Click "Sync Now" to collect real data.
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-2 pt-3 border-t border-[var(--border)]">
          <button
            onClick={handleDisconnect}
            disabled={disconnecting || syncing}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger)]/10 border border-[var(--danger)]/20 transition-colors min-h-[44px] active:scale-[0.98]"
          >
            <Trash2 className="w-4 h-4" />
            <span>{disconnecting ? 'Disconnecting...' : 'Disconnect Platform'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors min-h-[44px] rounded-lg"
            >
              Close
            </button>
            <button
              onClick={handleSync}
              disabled={syncing || disconnecting || !platformData.is_verified}
              title={!platformData.is_verified ? 'Ownership verification required before synchronization' : undefined}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-[var(--primary)] hover:opacity-90 disabled:opacity-40 text-[var(--on-primary)] transition-all shadow-sm min-h-[44px] active:scale-[0.98]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Platform'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
