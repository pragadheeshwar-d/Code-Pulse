import React from 'react';
import { Flame, Trophy, Sparkles, Check, Plus, RotateCcw } from 'lucide-react';
import { AntigravityCard } from './AntigravityCard';
import {
  LoginStreakState,
  getLast7DaysStrip,
  getNextMilestone
} from '../utils/loginStreak';

interface LoginStreakWidgetProps {
  streakState: LoginStreakState;
  onCelebrate: () => void;
  onSimulateNextDay: () => void;
  onResetStreak: () => void;
}

export const LoginStreakWidget: React.FC<LoginStreakWidgetProps> = ({
  streakState,
  onCelebrate,
  onSimulateNextDay,
  onResetStreak
}) => {
  const daysStrip = getLast7DaysStrip(streakState);
  const nextMilestone = getNextMilestone(streakState.currentStreak);
  const milestonePct = Math.min(100, Math.round((streakState.currentStreak / nextMilestone) * 100));

  return (
    <AntigravityCard
      floatIndex={5}
      glowTone="violet"
      className="p-4 sm:p-5"
      data-testid="login-streak-widget"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Streak Metrics & Milestone Progress */}
        <div className="space-y-3 flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#00F0FF]/20 to-[#7C3AED]/25 border border-[var(--accent)]/35 flex items-center justify-center shrink-0 shadow-[0_0_14px_rgba(0,240,255,0.2)]">
                <Flame className="w-4 h-4 text-[var(--warm)]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                    Daily Login Streak
                  </h3>
                  <span className="glass-pill px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold text-[var(--accent)]">
                    Active
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Consistent daily sign-ins tracked locally across sessions
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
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
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[var(--muted)]">
                Next milestone: <strong className="text-[var(--text)]">{nextMilestone} days</strong> ({streakState.totalCheckIns} total check-ins)
              </span>
              <span className="text-[var(--accent)] font-semibold">{milestonePct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--surface-hover)] border border-[var(--border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] via-[#7C3AED] to-[#9333EA] progress-morph transition-all duration-500"
                style={{ width: `${Math.max(milestonePct, 6)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right: 7-Day Check-In Strip + Interactive Controls */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
          {/* 7-day strip */}
          <div className="flex items-center gap-1.5">
            {daysStrip.map(day => (
              <div
                key={day.date}
                title={`${day.date}${day.checkedIn ? ' — Checked in' : ''}`}
                className={`flex flex-col items-center gap-1 px-2 py-1.5 rounded-xl border transition-all ${
                  day.checkedIn
                    ? 'bg-[var(--accent-muted)] border-[var(--accent)]/45 text-[var(--accent)] shadow-[0_0_12px_rgba(0,240,255,0.16)]'
                    : day.isToday
                      ? 'bg-[var(--surface-hover)] border-[var(--neon-violet)]/45 text-[var(--text)]'
                      : 'bg-[var(--glass-pill-bg)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                <span className="text-[10px] font-mono font-medium">{day.label}</span>
                <span className="w-4 h-4 rounded-full flex items-center justify-center">
                  {day.checkedIn ? (
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-current opacity-40" />
                  )}
                </span>
              </div>
            ))}
          </div>

          {/* Interactive Test & Appreciation Controls */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={onCelebrate}
              className="liquid-btn elastic-pill glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]/50 inline-flex items-center gap-1"
              title="Trigger appreciation celebration"
            >
              <Sparkles className="w-3 h-3" />
              <span>Celebrate</span>
            </button>
            <button
              type="button"
              onClick={onSimulateNextDay}
              className="liquid-btn elastic-pill glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--text)] hover:border-[var(--neon-violet)]/50 inline-flex items-center gap-1"
              title="Simulate next-day login check-in to test streak"
            >
              <Plus className="w-3 h-3 text-[var(--neon-violet)]" />
              <span>Next Day Check-in</span>
            </button>
            <button
              type="button"
              onClick={onResetStreak}
              aria-label="Reset local login streak"
              title="Reset local login streak"
              className="liquid-btn elastic-pill glass-pill p-1.5 rounded-xl text-[var(--muted)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </AntigravityCard>
  );
};
