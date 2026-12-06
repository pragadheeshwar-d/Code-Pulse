import React from 'react';
import {
  Rocket,
  ArrowRight,
  Sparkles,
  Grid3X3,
  Briefcase,
  BookOpen,
  Library,
  ExternalLink
} from 'lucide-react';
import { PracticeDashboardSummary } from '../types';
import { NavItem } from './Sidebar';

interface PracticeHubDashboardSectionProps {
  summary: PracticeDashboardSummary | null;
  onNavigate: (tab: NavItem) => void;
}

export const PracticeHubDashboardSection: React.FC<PracticeHubDashboardSectionProps> = ({
  summary,
  onNavigate
}) => {
  const topRec = summary?.smartRecommendation;
  const patternsSummary = summary?.patternsSummary;
  const interviewSummary = summary?.interviewSummary;
  const problemSetsSummary = summary?.problemSetsSummary;
  const allProblemsSummary = summary?.allProblemsSummary;

  return (
    <section
      aria-label="Practice Hub"
      className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3"
    >
      {/* Practice Hub Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-start sm:items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent-muted)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div>
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
              Practice Hub
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Personalized practice recommendations to level up your skills.
            </p>
          </div>
        </div>
        <button
          onClick={() => onNavigate('practice-recommendations')}
          className="text-xs font-medium text-[var(--accent)] hover:underline flex items-center gap-1 self-start sm:self-auto shrink-0"
        >
          <span>Go to Practice Hub</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Compact Feature Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* A. Smart Recommendation (Primary Card) */}
        <div className="lg:col-span-4 p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/40 transition-colors flex flex-col justify-between gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--accent)] uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Smart Recommendation
              </span>
              {topRec && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] capitalize">
                  {topRec.problem.platform} · {topRec.problem.difficulty}
                </span>
              )}
            </div>

            {topRec ? (
              <>
                <h4 className="text-xs font-semibold text-[var(--text)] truncate">
                  {topRec.problem.title}
                </h4>
                <p className="text-[11px] text-[var(--muted)] leading-snug line-clamp-2">
                  {topRec.reason}
                </p>
              </>
            ) : (
              <p className="text-[11px] text-[var(--muted)] leading-snug">
                Personalized next-problem suggestion tailored to your solved history and weak topics.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {topRec ? (
              <a
                href={topRec.problem.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] text-[#0A0A0B] font-semibold text-[11px] hover:opacity-90 transition"
              >
                <span>Start Practicing</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <button
                onClick={() => onNavigate('practice-recommendations')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--accent)] text-[#0A0A0B] font-semibold text-[11px] hover:opacity-90 transition"
              >
                <span>Start Practicing</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            <button
              onClick={() => onNavigate('practice-recommendations')}
              className="text-[11px] text-[var(--muted)] hover:text-[var(--text)] transition"
            >
              More picks →
            </button>
          </div>
        </div>

        {/* B, C, D, E Compact Navigation Cards */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {/* B. DSA Patterns */}
          <button
            onClick={() => onNavigate('practice-patterns')}
            className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/40 transition-colors text-left flex flex-col justify-between gap-2 group"
          >
            <div className="space-y-1.5 w-full">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                  <Grid3X3 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  DSA Patterns
                </span>
                <span className="text-[10px] font-mono text-[var(--accent)]">
                  {patternsSummary ? `${patternsSummary.overallCompletionPercentage}%` : '30'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] line-clamp-2">
                {patternsSummary?.popularPatterns?.length
                  ? patternsSummary.popularPatterns.map(p => p.name).join(' · ')
                  : 'Sliding Window, Two Pointers, DP & Graphs'}
              </p>
            </div>
            <div className="w-full h-1 bg-[var(--surface)] rounded-full overflow-hidden border border-[var(--border)]">
              <div
                className="h-full bg-[var(--accent)] rounded-full transition-all"
                style={{ width: `${Math.min(100, patternsSummary?.overallCompletionPercentage || 0)}%` }}
              />
            </div>
          </button>

          {/* C. Interview Preparation */}
          <button
            onClick={() => onNavigate('practice-interview')}
            className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/40 transition-colors text-left flex flex-col justify-between gap-2 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                  <Briefcase className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  Interview Prep
                </span>
                <span className="text-[10px] font-mono text-[var(--muted)]">
                  {interviewSummary?.totalCollections || 13} tracks
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] line-clamp-2">
                TCS, Infosys, Amazon, Google, Microsoft, Zoho &amp; more
              </p>
            </div>
            <span className="text-[10px] font-mono text-[var(--accent)] flex items-center gap-1">
              Explore tracks <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          {/* D. Problem Sets */}
          <button
            onClick={() => onNavigate('practice-sets')}
            className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/40 transition-colors text-left flex flex-col justify-between gap-2 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                  <BookOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  Problem Sets
                </span>
                <span className="text-[10px] font-mono text-[var(--muted)]">
                  {problemSetsSummary?.totalSets || 10} sets
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] line-clamp-2">
                30-day, 60-day &amp; 90-day plans, Blind 75, NeetCode 150, Striver A2Z
              </p>
            </div>
            <span className="text-[10px] font-mono text-[var(--accent)] flex items-center gap-1">
              View roadmaps <ArrowRight className="w-3 h-3" />
            </span>
          </button>

          {/* E. All Problems */}
          <button
            onClick={() => onNavigate('practice-problems')}
            className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/40 transition-colors text-left flex flex-col justify-between gap-2 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
                  <Library className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  All Problems
                </span>
                <span className="text-[10px] font-mono text-[var(--muted)]">
                  {allProblemsSummary?.platformCount || 7} platforms
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] line-clamp-2">
                Unified problem library across LeetCode, Codeforces, CodeChef, GFG, AtCoder &amp; more
              </p>
            </div>
            <span className="text-[10px] font-mono text-[var(--accent)] flex items-center gap-1">
              Browse library <ArrowRight className="w-3 h-3" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
