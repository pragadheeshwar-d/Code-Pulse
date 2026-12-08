import React from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { PlatformCardData, PlatformType } from '../types';
import { PlatformIcon } from './PlatformIcon';
import { AntigravityCard } from './AntigravityCard';

interface PlatformCardProps {
  data: PlatformCardData;
  onConnect: (platform: PlatformType) => void;
  onManage: (platform: PlatformType) => void;
  floatIndex?: 1 | 2 | 3 | 4 | 5 | 6;
}

export const PlatformCard: React.FC<PlatformCardProps> = ({
  data,
  onConnect,
  onManage,
  floatIndex = 2
}) => {
  const getPlatformConfig = (platform: PlatformType) => {
    switch (platform) {
      case 'leetcode':
        return {
          name: 'LeetCode',
          shortName: 'LeetCode',
          borderColor: 'border-[var(--border)] hover:border-[var(--warm)]/50',
          accentColor: 'text-[var(--warm)]',
          badgeBg: 'bg-[var(--warm)]/10 text-[var(--warm)] border-[var(--warm)]/30',
          iconSvg: <PlatformIcon platform="leetcode" />
        };
      case 'codechef':
        return {
          name: 'CodeChef',
          shortName: 'CodeChef',
          borderColor: 'border-[var(--border)] hover:border-[var(--warm)]/50',
          accentColor: 'text-[var(--warm)]',
          badgeBg: 'bg-[var(--warm)]/10 text-[var(--warm)] border-[var(--warm)]/30',
          iconSvg: <PlatformIcon platform="codechef" />
        };
      case 'geeksforgeeks':
        return {
          name: 'GeeksforGeeks',
          shortName: 'GFG',
          borderColor: 'border-[var(--border)] hover:border-[var(--accent)]/50',
          accentColor: 'text-[var(--accent)]',
          badgeBg: 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30',
          iconSvg: <PlatformIcon platform="geeksforgeeks" />
        };
      case 'codeforces':
        return {
          name: 'Codeforces',
          shortName: 'Codeforces',
          borderColor: 'border-[var(--border)] hover:border-[var(--accent)]/50',
          accentColor: 'text-[var(--accent)]',
          badgeBg: 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30',
          iconSvg: <PlatformIcon platform="codeforces" />
        };
      case 'atcoder':
        return {
          name: 'AtCoder',
          shortName: 'AtCoder',
          borderColor: 'border-[var(--border)] hover:border-[var(--accent)]/50',
          accentColor: 'text-[var(--accent)]',
          badgeBg: 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30',
          iconSvg: <PlatformIcon platform="atcoder" />
        };
    }
  };

  const config = getPlatformConfig(data.platform);
  const isConnected = data.connected;

  const formatLastSync = (iso: string | null) => {
    if (!iso) return 'Never';
    try {
      const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      return `${Math.floor(diffSec / 86400)}d ago`;
    } catch {
      return 'Never';
    }
  };

  return (
    <AntigravityCard
      floatIndex={floatIndex}
      glowTone={data.platform === 'leetcode' || data.platform === 'codechef' ? 'violet' : 'cyan'}
      className={`p-4 xl:p-5 h-full group ${config.borderColor}`}
    >
      <div className="flex flex-col justify-between h-full">
        <div>
          {/* Top Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10 min-h-[48px]">
            <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
              <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(0,240,255,0.1)]">
                {config.iconSvg}
              </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-[var(--text)] text-xs sm:text-sm tracking-tight truncate font-sans">
                {config.name}
              </h3>
              <span className="text-[10px] font-mono truncate block h-4 leading-4 text-[var(--muted)]">
                {isConnected && data.username ? `@${data.username}` : 'Not connected'}
              </span>
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 shrink-0"
            role="status"
            aria-label={`Status: ${data.connection_status === 'error' ? 'Needs attention' : isConnected ? (data.is_verified ? 'Verified' : 'Unverified') : 'Not connected'}`}
          >
            {isConnected && data.is_verified ? (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[10px] font-mono font-bold text-[var(--accent)]">
                <ShieldCheck className="w-3 h-3 text-[var(--accent)]" />
                <span>Verified</span>
              </span>
            ) : isConnected && !data.is_verified ? (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--warm)]/15 border border-[var(--warm)]/30 text-[10px] font-mono font-bold text-[var(--warm)]">
                <ShieldAlert className="w-3 h-3 text-[var(--warm)]" />
                <span>Unverified</span>
              </span>
            ) : (
              <>
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    data.connection_status === 'error'
                      ? 'bg-[var(--danger)]'
                      : 'bg-[var(--muted)]/40'
                  }`}
                />
                <span
                  className={`text-[10px] font-mono font-medium ${
                    data.connection_status === 'error'
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  {data.connection_status === 'error' ? 'Needs attention' : 'Not connected'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Telemetry Stats Grid */}
        <div className="py-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Problems Solved</span>
            <span className="font-mono font-bold text-[var(--text)] tabular-nums">
              {isConnected && data.stats ? data.stats.total_solved : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Rating</span>
            <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
              {isConnected && data.stats?.rating !== null && data.stats?.rating !== undefined ? (
                <>
                  {data.stats.rating}
                  {(data.stats.highest_rating ?? data.highest_rating) ? (
                    <span className="text-[10px] text-[var(--muted)] font-normal ml-1">
                      (max {data.stats.highest_rating ?? data.highest_rating})
                    </span>
                  ) : null}
                </>
              ) : '—'}
            </span>
          </div>

          {(data.platform === 'codeforces' || data.platform === 'atcoder') && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">
                  {data.platform === 'atcoder' ? 'Tier Color' : 'Rank'}
                </span>
                <span className="font-mono font-medium text-[var(--text)] capitalize truncate max-w-[130px]">
                  {isConnected
                    ? (data.rating_color || data.current_rank || data.stats?.rating_color || data.stats?.current_rank || 'Unrated')
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Contests</span>
                <span className="font-mono font-medium text-[var(--text)] tabular-nums">
                  {isConnected ? (data.stats?.contest_count ?? data.contest_count ?? 0) : '—'}
                </span>
              </div>
            </>
          )}

          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Current Streak</span>
            <span className="font-mono font-medium text-[var(--warm)] tabular-nums">
              {isConnected && data.stats ? `${data.stats.current_streak}d` : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Max Streak</span>
            <span className="font-mono font-medium text-[var(--warm)] tabular-nums">
              {isConnected && data.stats ? `${data.stats.longest_streak ?? data.stats.current_streak}d` : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-[var(--border)]">
            <span className="text-[11px] text-[var(--muted)]">Last Synced</span>
            <span className="font-mono text-[11px] text-[var(--muted)]">
              {formatLastSync(data.last_synced_at)}
            </span>
          </div>
        </div>
      </div>

      {/* Action Button */}
      <div className="pt-2">
        {isConnected && data.is_verified ? (
          <button
            onClick={() => onManage(data.platform)}
            aria-label={`Manage ${config.name} account`}
            className="liquid-btn w-full h-8 sm:h-9 px-3 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-[var(--text)] border border-white/15 hover:border-[#00F0FF]/40 transition-all flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span>Manage Account →</span>
          </button>
        ) : isConnected && !data.is_verified ? (
          <button
            onClick={() => onConnect(data.platform)}
            aria-label={`Verify ownership for ${config.name}`}
            className="liquid-btn w-full h-8 sm:h-9 px-3 rounded-xl text-xs font-bold bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 text-[#00F0FF] border border-[#00F0FF]/40 transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Verify Ownership →</span>
          </button>
        ) : (
          <button
            onClick={() => onConnect(data.platform)}
            aria-label={`Connect ${config.name} account`}
            className="liquid-btn w-full h-8 sm:h-9 px-3 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#00F0FF] to-[#8A2BE2] text-[#050612] shadow-[0_0_20px_rgba(0,240,255,0.28)] transition-all flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span>Connect Account →</span>
          </button>
        )}
      </div>
      </div>
    </AntigravityCard>
  );
};
