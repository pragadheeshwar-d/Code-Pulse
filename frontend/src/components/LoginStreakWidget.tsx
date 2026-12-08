import React from 'react';
import {
  Flame,
  Trophy,
  Sparkles,
  Zap,
  ShieldCheck,
  Award,
  Star,
  Medal,
  Crown,
  Gem,
  Rocket,
  Infinity as InfinityIcon,
  Lock
} from 'lucide-react';
import { AntigravityCard } from './AntigravityCard';
import {
  LoginStreakState,
  getNextMilestone
} from '../utils/loginStreak';

interface LoginStreakWidgetProps {
  streakState: LoginStreakState;
  onCelebrate?: () => void;
  onSimulateNextDay?: () => void;
  onResetStreak?: () => void;
}

const STREAK_BADGES = [
  { days: 1, label: 'First Pulse', icon: Zap, tone: 'from-cyan-400/25 to-blue-500/20 border-cyan-400/50 text-cyan-400' },
  { days: 3, label: '3d Spark', icon: Sparkles, tone: 'from-violet-400/25 to-fuchsia-500/20 border-violet-400/50 text-violet-400' },
  { days: 7, label: 'Week Pro', icon: ShieldCheck, tone: 'from-emerald-400/25 to-teal-500/20 border-emerald-400/50 text-emerald-400' },
  { days: 14, label: 'Fortnight', icon: Award, tone: 'from-sky-400/25 to-indigo-500/20 border-sky-400/50 text-sky-400' },
  { days: 30, label: 'Monthly', icon: Star, tone: 'from-amber-400/25 to-orange-500/20 border-amber-400/50 text-amber-400' },
  { days: 60, label: 'Iron Coder', icon: Medal, tone: 'from-rose-400/25 to-pink-500/20 border-rose-400/50 text-rose-400' },
  { days: 100, label: 'Centurion', icon: Crown, tone: 'from-yellow-400/30 to-amber-500/25 border-yellow-400/60 text-yellow-400' },
  { days: 180, label: 'Half-Year', icon: Gem, tone: 'from-teal-400/25 to-cyan-500/20 border-teal-400/50 text-teal-400' },
  { days: 365, label: 'Annual Pro', icon: Rocket, tone: 'from-indigo-400/25 to-purple-500/20 border-indigo-400/50 text-indigo-400' },
  { days: 500, label: 'Immortal', icon: InfinityIcon, tone: 'from-fuchsia-400/30 to-rose-500/25 border-fuchsia-400/60 text-fuchsia-400' }
];

export const LoginStreakWidget: React.FC<LoginStreakWidgetProps> = ({
  streakState,
  onCelebrate
}) => {
  const nextMilestone = getNextMilestone(streakState.currentStreak);
  const milestonePct = Math.min(100, Math.round((streakState.currentStreak / nextMilestone) * 100));
  const bestOrCurrent = Math.max(streakState.bestStreak, streakState.currentStreak);
  const unlockedCount = STREAK_BADGES.filter(b => bestOrCurrent >= b.days).length;

  return (
    <AntigravityCard
      floatIndex={5}
      glowTone="violet"
      className="p-4 sm:p-5"
      data-testid="login-streak-widget"
    >
      <div className="flex flex-col gap-4">
        {/* Top: Streak Metrics & Milestone Progress */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#00F0FF]/20 to-[#7C3AED]/25 border border-[var(--accent)]/35 flex items-center justify-center shrink-0 shadow-[0_0_14px_rgba(0,240,255,0.2)]">
                <Flame className="w-4 h-4 text-[var(--warm)]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)] whitespace-nowrap">
                    Daily Login Streak
                  </h3>
                  <span className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold text-[var(--accent)]">
                    Active
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)] mt-0.5 truncate">
                  Consistent daily sign-ins tracked across sessions
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="text-xl sm:text-2xl font-bold font-mono text-[var(--text)] tabular-nums glow-text-cyan">
                  {streakState.currentStreak}d
                </div>
                <div className="text-[10px] font-mono text-[var(--muted)]">Current</div>
              </div>
              <div className="h-7 w-px bg-[var(--border)]" />
              <div className="text-right">
                <div className="text-base sm:text-lg font-bold font-mono text-[var(--warm)] tabular-nums flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{streakState.bestStreak}d</span>
                </div>
                <div className="text-[10px] font-mono text-[var(--muted)]">Best</div>
              </div>
            </div>
          </div>

          {/* Milestone Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono gap-2">
              <span className="text-[var(--muted)]">
                Next milestone: <strong className="text-[var(--text)]">{nextMilestone} days</strong> ({streakState.totalCheckIns} total check-ins)
              </span>
              <span className="text-[var(--accent)] font-semibold shrink-0">{milestonePct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--surface-hover)] border border-[var(--border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] via-[#7C3AED] to-[#9333EA] progress-morph transition-all duration-500"
                style={{ width: `${Math.max(milestonePct, 6)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Bottom: CodePulse Activity Badges */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--muted)]">
            <span>Activity Badges</span>
            <span className="glass-pill px-2 py-0.5 rounded-full text-[var(--accent)] font-semibold">
              {unlockedCount} / {STREAK_BADGES.length} Unlocked
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1.5 touch-scroll">
            {STREAK_BADGES.map(badge => {
              const unlocked = bestOrCurrent >= badge.days;
              const BadgeIcon = badge.icon;
              return (
                <button
                  key={badge.days}
                  type="button"
                  onClick={() => unlocked && onCelebrate?.()}
                  disabled={!unlocked}
                  title={
                    unlocked
                      ? `${badge.label} (${badge.days}d active) — Unlocked`
                      : `${badge.label} — Stay active for ${badge.days} days to unlock`
                  }
                  className={`shrink-0 min-w-[78px] flex flex-col items-center justify-center gap-1 px-2.5 py-2 rounded-xl border transition-all ${
                    unlocked
                      ? `bg-gradient-to-br ${badge.tone} shadow-[0_0_12px_rgba(0,240,255,0.14)] hover:scale-[1.03] cursor-pointer`
                      : 'bg-[var(--glass-pill-bg)] border-[var(--border)] text-[var(--muted)] opacity-55 cursor-default'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full flex items-center justify-center">
                    {unlocked ? (
                      <BadgeIcon className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3 h-3 opacity-60" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono font-semibold leading-none">
                    {badge.days}d
                  </span>
                  <span className="text-[9px] font-sans leading-none truncate w-full text-center">
                    {badge.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </AntigravityCard>
  );
};
