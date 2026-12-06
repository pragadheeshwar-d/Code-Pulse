import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, RefreshCw, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { api } from '../services/api';
import { PracticeRecommendationsResponse, PracticeStatus } from '../types';
import { PracticeProblemRow } from '../components/PracticeProblemRow';
import { useToast } from '../components/Toast';

export const PracticeRecommendationsPage: React.FC<{ onConnectClick?: () => void }> = ({
  onConnectClick
}) => {
  const { error: toastError, success: toastSuccess } = useToast();
  const [data, setData] = useState<PracticeRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPracticeRecommendations();
      setData(res);
    } catch (err: any) {
      toastError('Failed to load recommendations', err.message);
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const handleStatusChange = async (problemId: string, nextStatus: PracticeStatus) => {
    setUpdatingId(problemId);
    try {
      await api.updatePracticeProgress(problemId, nextStatus);
      toastSuccess('Progress updated', `Marked problem as ${nextStatus}.`);
      await loadRecommendations();
    } catch (err: any) {
      toastError('Update failed', err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
        <div className="h-64 bg-[var(--surface)] border border-[var(--border)] rounded-xl" />
      </div>
    );
  }

  const recommendations = data?.recommendations || [];
  const categories = ['all', ...Array.from(new Set(recommendations.map(r => r.category)))];
  const visible = selectedCategory === 'all'
    ? recommendations
    : recommendations.filter(r => r.category === selectedCategory);

  const historyStatus = data?.historyStatus || 'unavailable';
  const summary = data?.historySummary;

  return (
    <div className="space-y-5">
      {/* History Status & Context Banner */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {historyStatus === 'verified' ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
            ) : historyStatus === 'partial' ? (
              <Info className="w-4 h-4 text-[var(--warm)] mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[var(--muted)] mt-0.5 shrink-0" />
            )}
            <div>
              <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                {historyStatus === 'verified'
                  ? 'Personalized via Verified Coding History'
                  : historyStatus === 'partial'
                    ? 'Partially Personalized (Limited Problem-Level Sync)'
                    : 'Starter Mode (No Verified History Synced)'}
              </h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {historyStatus === 'verified'
                  ? `Analyzed ${summary?.verifiedSolvedProblemsCount || 0} verified solved problems across ${summary?.connectedPlatforms.join(', ') || 'connected platforms'}.`
                  : historyStatus === 'partial'
                    ? 'Some connected platforms do not expose individual problem history; manual Practice Hub tracking is also included.'
                    : 'Connect a coding platform or mark problems below to tailor recommendations to your actual weak topics.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {historyStatus === 'unavailable' && onConnectClick && (
              <button
                onClick={onConnectClick}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[#0A0A0B] text-xs font-semibold hover:opacity-90 transition"
              >
                Connect Platform
              </button>
            )}
            <button
              onClick={loadRecommendations}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] hover:bg-[var(--surface-hover)] transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Verified History Snapshot */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--border-subtle)] text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
              <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Difficulty Split</span>
              <p className="font-mono font-semibold text-[var(--text)] mt-0.5">
                {summary.difficulty.easy}E · {summary.difficulty.medium}M · {summary.difficulty.hard}H
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
              <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Verified Solves</span>
              <p className="font-mono font-semibold text-[var(--accent)] mt-0.5">
                {summary.verifiedSolvedProblemsCount} problems
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
              <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Strongest Area</span>
              <p className="font-medium text-[var(--text)] truncate mt-0.5">
                {summary.strongestPatterns[0]?.name || 'Not yet established'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)]">
              <span className="text-[10px] font-mono text-[var(--muted)] uppercase">Focus Gap</span>
              <p className="font-medium text-[var(--warm)] truncate mt-0.5">
                {summary.weakPatterns[0]?.name || 'Sliding Window'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
              selectedCategory === cat
                ? 'bg-[var(--surface-active)] text-[var(--accent)] border-[var(--accent)]/40 font-semibold'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]'
            }`}
          >
            {cat === 'all' ? `All Categories (${recommendations.length})` : cat}
          </button>
        ))}
      </div>

      {/* Recommendations List */}
      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-[var(--border-subtle)]">
          <Sparkles className="w-4 h-4 text-[var(--accent)]" />
          <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
            Recommended Next Problems
          </h3>
        </div>

        <div className="space-y-2.5">
          {visible.map(rec => (
            <PracticeProblemRow
              key={`${rec.category}_${rec.problem.id}`}
              problem={rec.problem}
              badgeLabel={rec.category}
              reason={rec.reason}
              onStatusChange={handleStatusChange}
              updatingId={updatingId}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
