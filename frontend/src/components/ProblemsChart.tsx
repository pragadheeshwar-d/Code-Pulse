import React from 'react';
import { TrendingUp, Clock, Calendar, CalendarDays, CalendarRange, Sparkles, Infinity as InfinityIcon } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { ChartPoint } from '../types';
import { AntigravityCard } from './AntigravityCard';

interface ProblemsChartProps {
  data: ChartPoint[];
  period: string;
  onPeriodChange: (period: string) => void;
  hasConnectedPlatforms: boolean;
  onConnectClick?: () => void;
}

const PERIOD_ITEMS: Array<{ id: string; label: string; icon: React.ElementType }> = [
  { id: '7d', label: 'Last 7 days', icon: Clock },
  { id: '30d', label: 'Last 30 days', icon: Calendar },
  { id: '3m', label: 'Last 3 months', icon: CalendarDays },
  { id: '6m', label: 'Last 6 months', icon: CalendarRange },
  { id: '1y', label: 'Last 1 year', icon: Sparkles },
  { id: 'all', label: 'All time', icon: InfinityIcon }
];

export const ProblemsChart: React.FC<ProblemsChartProps> = ({
  data,
  period,
  onPeriodChange,
  hasConnectedPlatforms,
  onConnectClick
}) => {
  const hasData = hasConnectedPlatforms && data.length > 0;

  const formatDateTick = (dateStr: string) => {
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  const periodTotalSolved = hasData ? data.reduce((acc, cur) => acc + (cur.daily || 0), 0) : 0;

  return (
    <AntigravityCard disableFloat glowTone="cyan" className="p-4 sm:p-5 flex flex-col justify-between">
      {/* Chart Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-[#00F0FF]/12 text-[#00F0FF] border border-[#00F0FF]/30 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(0,240,255,0.2)]">
                <TrendingUp className="w-3.5 h-3.5 text-[#00F0FF]" />
              </div>
              <h3 className="font-semibold text-[var(--text)] text-sm tracking-tight font-sans">Problems Solved Trajectory</h3>
            </div>
            {hasData && (
              <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#00F0FF]/12 text-[#00F0FF] border border-[#00F0FF]/30 shrink-0 font-medium">
                +{periodTotalSolved} in window
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted)] mt-1">
            Verified cumulative trajectory across all connected competitive programming profiles
          </p>
        </div>

        {/* Symbol-Only Time Range Pills */}
        <div className="flex items-center gap-1 bg-[var(--glass-pill-bg)] backdrop-blur-md p-1 rounded-xl border border-[var(--border)] self-start xl:self-auto shrink-0">
          {PERIOD_ITEMS.map(item => {
            const Icon = item.icon;
            const isActive = period.toLowerCase() === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onPeriodChange(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`liquid-btn elastic-pill w-7 h-7 rounded-lg flex items-center justify-center transition-all shrink-0 ${
                  isActive
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart Canvas or Empty State */}
      <div className="h-60 sm:h-64 lg:h-72 w-full relative flex items-center justify-center pt-2">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="cyberEmeraldProblemsGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00F0FF" stopOpacity={0.45} />
                  <stop offset="55%" stopColor="#8A2BE2" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="#4D00FF" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="cyberStrokeGradient" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#00F0FF" />
                  <stop offset="60%" stopColor="#8A2BE2" />
                  <stop offset="100%" stopColor="#00F0FF" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
              <XAxis
                dataKey="date"
                stroke="var(--muted)"
                tick={{ fill: 'var(--muted)', fontSize: 10 }}
                tickFormatter={formatDateTick}
                minTickGap={36}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
              />
              <YAxis
                stroke="var(--muted)"
                tick={{ fill: 'var(--muted)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                domain={['auto', 'auto']}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const point = payload[0].payload as ChartPoint;
                    const dateFormatted = formatDateTick(point.date);
                    return (
                      <div className="glass-panel rounded-xl p-3 shadow-2xl text-xs space-y-1.5 min-w-[180px]">
                        <div className="font-semibold text-[var(--text)] border-b border-[var(--border)] pb-1 font-mono">{dateFormatted} ({point.date})</div>
                        <div className="flex items-center justify-between gap-3 text-[var(--muted)]">
                          <span>Daily Delta:</span>
                          <span className="font-mono text-[var(--accent)] font-bold">+{point.daily} solved</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-[var(--muted)]">
                          <span>Cumulative:</span>
                          <span className="font-mono text-[var(--accent)] font-bold">{point.cumulative} total</span>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Area
                type="monotone"
                dataKey="cumulative"
                stroke="url(#cyberStrokeGradient)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#cyberEmeraldProblemsGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex flex-col items-center justify-center text-center p-6 w-full h-full border border-dashed border-white/15 rounded-xl bg-white/[0.02]">
            <svg
              className="w-12 h-10 text-[var(--muted)]/40 mb-2 stroke-current fill-none"
              viewBox="0 0 100 50"
              strokeWidth="2"
            >
              <path d="M 0,35 Q 25,45 50,25 T 100,10" />
            </svg>
            <p className="text-xs text-[var(--muted)] max-w-xs">
              Link a platform to track your continuous problem-solving progression.
            </p>
            {onConnectClick && (
              <button
                onClick={onConnectClick}
                className="mt-2.5 text-xs text-[var(--accent)] hover:underline font-semibold transition-colors flex items-center gap-1"
              >
                <span>Connect platform account →</span>
              </button>
            )}
          </div>
        )}
      </div>
    </AntigravityCard>
  );
};
