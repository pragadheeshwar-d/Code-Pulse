import React, { useState } from 'react';
import { Calendar, Flame, CheckCircle2, ExternalLink } from 'lucide-react';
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

  return (
    <div className="space-y-4 sm:space-y-5 animate-liquid-reveal">
      {/* 1. Header */}
      <div className="pb-3 border-b border-white/10">
        <h2 className="text-lg sm:text-xl font-bold text-[var(--text)] tracking-tight font-sans">
          Activity Timeline
        </h2>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          Daily problem solves, submission volume, and platform activity history
        </p>
      </div>

      {/* 2. Top Summary Cards */}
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
        <div className="lg:col-span-2">
          <ActivityHeatmap
            activityData={activityData}
            selectedPlatform={selectedPlatform}
            onSelectPlatform={onSelectPlatform}
            selectedDay={selectedDate}
            onSelectDay={d => setSelectedDate(prev => prev === d ? null : d)}
          />
        </div>

        <div className="lg:col-span-1">
          <RecentActivityTable
            problems={recentProblems}
            onViewAllClick={onViewAllProblems}
            limit={6}
          />
        </div>
      </div>

      {/* 4. Selected Day Detail View (Phase 10 requirement) */}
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
    </div>
  );
};
