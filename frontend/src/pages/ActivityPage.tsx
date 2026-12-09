import React, { useMemo, useState } from 'react';
import { Calendar, Flame, CheckCircle2, ExternalLink, TrendingUp, Target, Sparkles } from 'lucide-react';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { RecentActivityTable } from '../components/RecentActivityTable';
import { HeatmapDay, DashboardOverview, RecentProblem } from '../types';

interface ActivityPageProps {
  activityData: HeatmapDay[];
  selectedPlatform: string;
  onSelectPlatform: (p: string) => void;
  overview: DashboardOverview | null;
  recentProblems?: RecentProblem[];
  onViewAllProblems?: () => void;
}

export const ActivityPage: React.FC<ActivityPageProps> = ({
  activityData,
  selectedPlatform,
  onSelectPlatform,
  overview,
  recentProblems = [],
  onViewAllProblems = () => {}
}) => {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const selectedDayData = activityData.find(d => d.date === selectedDate) || null;

  // Filter problems solved on the selected date
  const selectedDayProblems = recentProblems.filter(p => {
    if (!selectedDate) return false;
    const pDate = p.date ? p.date.split('T')[0] : '';
    return pDate === selectedDate;
  });

  // Compute Quick Activity Insights from actual activityData
  const quickInsights = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const prevDate = new Date(currentYear, currentMonth - 1, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth();

    const activeDatesThisMonth = new Set<string>();
    let thisMonthTotal = 0;
    let prevMonthTotal = 0;

    for (const day of activityData) {
      if (!day.date) continue;
      const [yStr, mStr] = day.date.split('-');
      const y = Number(yStr);
      const m = Number(mStr) - 1;
      if (Number.isNaN(y) || Number.isNaN(m)) continue;

      const volume =
        day.problems_solved > 0
          ? day.problems_solved
          : day.count > 0
            ? day.count
            : day.submissions;
      const isActive = volume > 0;

      if (y === currentYear && m === currentMonth) {
        if (isActive) activeDatesThisMonth.add(day.date);
        thisMonthTotal += volume;
      } else if (y === prevYear && m === prevMonth) {
        prevMonthTotal += volume;
      }
    }

    const activeDaysThisMonth = activeDatesThisMonth.size;
    const daysElapsed = Math.max(1, now.getDate());
    const monthlyConsistency = Math.min(100, Math.round((activeDaysThisMonth / daysElapsed) * 100));

    let activityGrowth = 0;
    if (prevMonthTotal > 0) {
      activityGrowth = Math.round(((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100);
    } else if (thisMonthTotal > 0) {
      activityGrowth = 100;
    }

    const monthLabel = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });

    return {
      activeDaysThisMonth,
      activityGrowth,
      monthlyConsistency,
      monthLabel
    };
  }, [activityData]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-liquid-reveal">
      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] border border-[var(--accent)]/20 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div>
            <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono">
              Active Days
            </span>
            <p className="text-lg font-bold text-[var(--text)] font-mono mt-0.5">
              {overview?.active_days ?? 0}
            </p>
          </div>
        </div>

        <div className="p-3.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--warm-muted)] border border-[var(--warm)]/20 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 text-[var(--warm)]" />
          </div>
          <div>
            <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono">
              Current Streak
            </span>
            <p className="text-lg font-bold text-[var(--warm)] font-mono mt-0.5">
              {overview?.current_streak ?? 0} days
            </p>
          </div>
        </div>

        <div className="p-3.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--warm-muted)] border border-[var(--warm)]/20 flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 text-[var(--warm)]" />
          </div>
          <div>
            <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono">
              Max Streak
            </span>
            <p className="text-lg font-bold text-[var(--warm)] font-mono mt-0.5">
              {overview?.longest_streak ?? 0} days
            </p>
          </div>
        </div>
      </div>

      {/* 3. Heatmap & Recent Submissions Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 flex flex-col gap-5">
          <ActivityHeatmap
            activityData={activityData}
            selectedPlatform={selectedPlatform}
            onSelectPlatform={onSelectPlatform}
            selectedDay={selectedDate}
            onSelectDay={d => setSelectedDate(prev => prev === d ? null : d)}
          />

          {/* Selected Day Detail View (Phase 10 requirement) */}
          {selectedDayData && (
            <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono font-bold text-sm text-[var(--text)]">
                    {selectedDayData.date}
                  </span>
                  <span className="text-xs text-[var(--accent)] font-mono font-semibold">
                    {selectedDayData.problems_solved} solved · {selectedDayData.submissions} submissions
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedDayData.platforms.map((p, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold bg-[var(--surface-active)] text-[var(--text)] border border-[var(--border)]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              {selectedDayProblems.length > 0 ? (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono text-[var(--muted)] uppercase tracking-wider block">
                    Solved on this date:
                  </span>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {selectedDayProblems.map((prob, idx) => (
                      <div key={idx} className="py-1.5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                          <span className="text-[var(--text)] font-medium truncate">{prob.title}</span>
                          <span className="text-[10px] text-[var(--muted)] font-mono capitalize">
                            ({prob.platform})
                          </span>
                        </div>
                        {prob.url && (
                          <a
                            href={prob.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-[var(--accent)] hover:underline flex items-center gap-1 shrink-0 ml-2"
                          >
                            <span>View</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--muted)] font-mono py-1">
                  {selectedDayData.problems_solved > 0
                    ? `${selectedDayData.problems_solved} problem solves and ${selectedDayData.submissions} submissions recorded on this date across ${selectedDayData.platforms.join(', ')}.`
                    : 'No problems solved on this date.'}
                </p>
              )}
            </div>
          )}

          {/* Quick Activity Insights */}
          <section
            aria-label="Quick Activity Insights"
            data-testid="quick-activity-insights"
            className="px-4 py-3.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl"
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                <h3 className="text-xs font-semibold text-[var(--text)] tracking-tight font-sans">
                  Quick Activity Insights
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[var(--muted)]">
                {quickInsights.monthLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-0 sm:divide-x sm:divide-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5 sm:pr-4">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] border border-[var(--accent)]/20 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4 text-[var(--accent)]" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono truncate">
                    Active Days This Month
                  </span>
                  <p className="text-base font-bold text-[var(--text)] font-mono leading-tight mt-0.5 tabular-nums">
                    {quickInsights.activeDaysThisMonth}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 sm:px-4">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono truncate">
                    Activity Growth (%)
                  </span>
                  <p
                    className={`text-base font-bold font-mono leading-tight mt-0.5 tabular-nums ${
                      quickInsights.activityGrowth > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : quickInsights.activityGrowth < 0
                          ? 'text-rose-500'
                          : 'text-[var(--text)]'
                    }`}
                  >
                    {quickInsights.activityGrowth > 0
                      ? `+${quickInsights.activityGrowth}%`
                      : `${quickInsights.activityGrowth}%`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 sm:pl-4">
                <div className="w-8 h-8 rounded-lg bg-[var(--warm-muted)] border border-[var(--warm)]/20 flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4 text-[var(--warm)]" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-[var(--muted)] uppercase tracking-wider font-semibold block font-mono truncate">
                    Monthly Consistency (%)
                  </span>
                  <p className="text-base font-bold text-[var(--warm)] font-mono leading-tight mt-0.5 tabular-nums">
                    {quickInsights.monthlyConsistency}%
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="lg:col-span-1">
          <RecentActivityTable
            problems={recentProblems}
            onViewAllClick={onViewAllProblems}
            limit={6}
            compact
          />
        </div>
      </div>
    </div>
  );
};
