import React from 'react';
import { AntigravityCard } from './AntigravityCard';

interface MetricCardProps {
  title: string;
  value: string | number | null;
  icon: React.ElementType;
  iconColor?: string;
  hasData: boolean;
  onConnectClick?: () => void;
  badge?: string;
  subtitle?: string;
  floatIndex?: 1 | 2 | 3 | 4 | 5 | 6;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  icon: Icon,
  iconColor = 'text-[var(--accent)]',
  hasData,
  onConnectClick,
  badge,
  subtitle,
  floatIndex = 1
}) => {
  return (
    <AntigravityCard
      floatIndex={floatIndex}
      glowTone="cyan"
      className="p-3.5 sm:p-4 h-full group"
    >
      <div className="flex flex-col justify-between h-full">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(0,240,255,0.12)] group-hover:border-[#00F0FF]/40 transition-colors">
              <Icon className={`w-3.5 h-3.5 ${iconColor}`} />
            </div>
            <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-[var(--muted)] truncate">{title}</span>
          </div>
          {badge && (
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono font-semibold bg-[#00F0FF]/12 text-[#00F0FF] border border-[#00F0FF]/30 shrink-0 whitespace-nowrap shadow-[0_0_10px_rgba(0,240,255,0.15)]">
              {badge}
            </span>
          )}
        </div>

        <div className="mt-3">
          <div className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight font-mono truncate tabular-nums glow-text-cyan">
            {hasData && value !== null ? value : '—'}
          </div>

          <div className="min-h-[20px] flex items-center mt-1">
            {hasData ? (
              <p className="text-xs text-[var(--muted)] truncate leading-tight">
                <span>{subtitle || 'Verified stats'}</span>
              </p>
            ) : (
              <button
                onClick={onConnectClick}
                aria-label={`Connect platform to sync ${title}`}
                className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1 transition-colors font-medium rounded"
              >
                <span>Link Account →</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </AntigravityCard>
  );
};
