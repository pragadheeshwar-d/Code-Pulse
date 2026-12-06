import React from 'react';
import { ExternalLink, CheckCircle2, Circle } from 'lucide-react';
import { PracticeProblem, PracticeStatus } from '../types';

interface PracticeProblemRowProps {
  problem: PracticeProblem;
  reason?: string;
  badgeLabel?: string;
  onStatusChange?: (problemId: string, nextStatus: PracticeStatus) => void;
  updatingId?: string | null;
}

const PLATFORM_LABELS: Record<string, string> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
  geeksforgeeks: 'GFG',
  atcoder: 'AtCoder',
  hackerrank: 'HackerRank',
  hackerearth: 'HackerEarth'
};

export const PracticeProblemRow: React.FC<PracticeProblemRowProps> = ({
  problem,
  reason,
  badgeLabel
}) => {
  const isVerifiedSolved = problem.status === 'solved' && problem.progress_source === 'synced';

  const diffClass =
    problem.difficulty === 'Easy'
      ? 'text-[var(--accent)] bg-[var(--accent-muted)] border-[var(--accent)]/30'
      : problem.difficulty === 'Medium'
        ? 'text-[var(--warm)] bg-[var(--warm-muted)] border-[var(--warm)]/30'
        : 'text-[var(--danger)] bg-[var(--danger-muted)] border-[var(--danger)]/30';

  return (
    <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] hover:border-[var(--border)] transition-colors space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {badgeLabel && (
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/30">
                {badgeLabel}
              </span>
            )}
            <a
              href={problem.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-[var(--text)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5 min-w-0"
            >
              <span className="truncate">{problem.title}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--muted)]" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
            <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]">
              {PLATFORM_LABELS[problem.platform] || problem.platform}
            </span>
            <span className={`px-1.5 py-0.5 rounded border font-medium ${diffClass}`}>
              {problem.difficulty}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--muted)]">
              {problem.topic}
            </span>
            {problem.company_tags.slice(0, 3).map(tag => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--muted)]"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isVerifiedSolved ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border text-[var(--accent)] bg-[var(--accent-muted)] border-[var(--accent)]/30">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Solved</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border text-[var(--muted)] bg-[var(--bg)] border-[var(--border-subtle)]">
              <Circle className="w-3 h-3 shrink-0" />
              <span>Unsolved</span>
            </span>
          )}
          <a
            href={problem.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[11px] font-medium text-[var(--text)] transition"
          >
            <span>Solve</span>
            <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
          </a>
        </div>
      </div>

      {reason && (
        <p className="text-xs text-[var(--muted)] bg-[var(--surface)]/70 border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5 leading-relaxed">
          <span className="text-[var(--accent)] font-mono font-semibold mr-1.5">Why:</span>
          {reason}
        </p>
      )}
    </div>
  );
};
