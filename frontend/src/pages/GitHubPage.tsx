import React, { useState, useEffect, useMemo } from 'react';
import {
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GitCommit,
  Calendar
} from 'lucide-react';
import { api } from '../services/api';
import { UserProfile } from '../types';

interface GitHubContributionDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

interface GitHubPageProps {
  user: UserProfile | null;
}

export const GitHubPage: React.FC<GitHubPageProps> = () => {
  const [username, setUsername] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<GitHubContributionDay | null>(null);

  const fetchGitHub = async (userToFetch?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getGitHub(userToFetch);
      const ghData = res?.data !== undefined ? res.data : res;
      if (ghData && (ghData.login || ghData.username || ghData.public_repos !== undefined)) {
        setData(ghData);
        if (ghData.login || ghData.username) {
          setUsername(ghData.login || ghData.username);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch GitHub data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGitHub();
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.connectGitHub(username.trim());
      const ghData = res?.data !== undefined ? res.data : res;
      if (ghData && (ghData.login || ghData.username || ghData.public_repos !== undefined)) {
        setData(ghData);
        if (ghData.login || ghData.username) {
          setUsername(ghData.login || ghData.username);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to connect GitHub account');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setLoading(true);
    setError(null);
    try {
      await api.disconnectGitHub();
      setData(null);
      setUsername('');
    } catch (err: any) {
      setError(err?.message || 'Failed to disconnect GitHub');
    } finally {
      setLoading(false);
    }
  };

  const ghUser = data?.login || data?.username;
  const isConnected = !!(data && (data.login || data.username || data.connected));

  const contributionDays: GitHubContributionDay[] = Array.isArray(data?.contributions)
    ? data.contributions
    : [];

  const { weeks, monthLabels, totalContributions } = useMemo(() => {
    if (contributionDays.length === 0) {
      return { weeks: [] as Array<Array<GitHubContributionDay | null>>, monthLabels: [] as Array<{ label: string; colIndex: number }>, totalContributions: 0 };
    }

    const firstDate = new Date(`${contributionDays[0].date}T00:00:00Z`);
    const leadingBlanks = Number.isNaN(firstDate.getTime()) ? 0 : firstDate.getUTCDay();
    const padded: Array<GitHubContributionDay | null> = [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...contributionDays
    ];

    const cols: Array<Array<GitHubContributionDay | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      const slice = padded.slice(i, i + 7);
      while (slice.length < 7) slice.push(null);
      cols.push(slice);
    }

    const labels: Array<{ label: string; colIndex: number }> = [];
    let lastMonth = '';
    cols.forEach((col, colIndex) => {
      const firstValid = col.find((d) => d !== null);
      if (!firstValid) return;
      const dt = new Date(`${firstValid.date}T00:00:00Z`);
      if (Number.isNaN(dt.getTime())) return;
      const mLabel = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      if (mLabel !== lastMonth) {
        labels.push({ label: mLabel, colIndex });
        lastMonth = mLabel;
      }
    });

    const total =
      typeof data?.total_contributions === 'number'
        ? data.total_contributions
        : contributionDays.reduce((sum, d) => sum + d.count, 0);

    return { weeks: cols, monthLabels: labels, totalContributions: total };
  }, [contributionDays, data?.total_contributions]);

  const getLevelClass = (level: 0 | 1 | 2 | 3 | 4) => {
    switch (level) {
      case 1:
        return 'bg-[#9be9a8] border-[#9be9a8] dark:bg-[#0e4429] dark:border-[#0e4429]';
      case 2:
        return 'bg-[#40c463] border-[#40c463] dark:bg-[#006d32] dark:border-[#006d32]';
      case 3:
        return 'bg-[#30a14e] border-[#30a14e] dark:bg-[#26a641] dark:border-[#26a641]';
      case 4:
        return 'bg-[#216e39] border-[#216e39] dark:bg-[#39d353] dark:border-[#39d353] dark:shadow-[0_0_6px_rgba(57,211,83,0.45)]';
      default:
        return 'bg-[#ebedf0] border-black/5 dark:bg-[#161b22] dark:border-[#21262d]';
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Page Header */}
      <div className="pb-3 border-b border-[var(--border)]">
        <h2 className="text-lg sm:text-xl font-bold text-[var(--text)] tracking-tight font-sans">
          GitHub Integration
        </h2>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          Link your GitHub handle to cross-reference software repositories alongside competitive problem solving
        </p>
      </div>

      {/* 2. Connect / Search Form */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4">
        <form onSubmit={handleConnect} className="space-y-3">
          <div>
            <label className="block text-xs font-mono font-semibold uppercase tracking-wider text-[var(--muted)] mb-1.5">
              GitHub Username
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. torvalds, octocat"
                className="flex-1 px-3.5 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)] placeholder-[var(--muted)]/60 focus:outline-none focus:border-[var(--accent)] font-mono min-h-[34px]"
              />
              <button
                type="submit"
                disabled={loading || !username.trim()}
                className="px-4 py-1.5 bg-[var(--primary)] hover:opacity-90 disabled:opacity-50 text-[var(--on-primary)] rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2 min-h-[34px] shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Fetching...' : isConnected ? 'Update Handle' : 'Connect GitHub'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-[var(--danger-muted)] border border-[var(--danger)]/30 rounded-lg flex items-center gap-2 text-xs text-[var(--danger)] font-mono">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </form>
      </div>

      {/* 3. GitHub Profile & Metrics */}
      {isConnected && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-3">
              {data.avatar_url ? (
                <img
                  src={data.avatar_url}
                  alt={ghUser}
                  className="w-10 h-10 rounded-lg border border-[var(--border)] object-cover"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center font-bold text-xs text-[var(--text)] font-mono">
                  GH
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--text)] font-mono">@{ghUser}</h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded text-[10px] font-semibold bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/20 font-mono">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Connected</span>
                  </span>
                </div>
                {data.bio && <p className="text-xs text-[var(--muted)] mt-0.5">{data.bio}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              {(data.html_url || data.profile_url) && (
                <a
                  href={data.html_url || data.profile_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--bg)] hover:bg-[var(--surface-hover)] text-[var(--text)] border border-[var(--border)] rounded-lg text-xs font-medium transition"
                >
                  <span>View on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--danger-muted)] hover:opacity-90 text-[var(--danger)] border border-[var(--danger)]/30 rounded-lg text-xs font-medium transition"
              >
                <span>Disconnect</span>
              </button>
            </div>
          </div>

          {/* GitHub Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg">
              <span className="text-[10px] text-[var(--muted)] uppercase font-mono block">Public Repos</span>
              <p className="text-base font-bold text-[var(--text)] font-mono mt-1">{data.public_repos ?? 0}</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg">
              <span className="text-[10px] text-[var(--muted)] uppercase font-mono block">Followers</span>
              <p className="text-base font-bold text-[var(--text)] font-mono mt-1">{data.followers ?? 0}</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg">
              <span className="text-[10px] text-[var(--muted)] uppercase font-mono block">Following</span>
              <p className="text-base font-bold text-[var(--text)] font-mono mt-1">{data.following ?? 0}</p>
            </div>
            <div className="p-3 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg">
              <span className="text-[10px] text-[var(--muted)] uppercase font-mono block">Public Gists</span>
              <p className="text-base font-bold text-[var(--text)] font-mono mt-1">{data.public_gists ?? 0}</p>
            </div>
          </div>

          {/* GitHub Contribution Heatmap */}
          <div className="p-4 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text)]">
                  Contribution Heatmap
                </h4>
                {weeks.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/25">
                    {totalContributions.toLocaleString()} contributions in the last year
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)]">
                <span>Less</span>
                {([0, 1, 2, 3, 4] as const).map((lvl) => (
                  <span
                    key={lvl}
                    className={`w-2.5 h-2.5 rounded-[3px] border ${getLevelClass(lvl)}`}
                  />
                ))}
                <span>More</span>
              </div>
            </div>

            {weeks.length > 0 ? (
              <div className="overflow-x-auto pb-1 touch-scroll">
                <div className="inline-block min-w-full">
                  {/* Month Labels */}
                  <div className="flex items-center pl-7 mb-1 text-[10px] font-mono text-[var(--muted)] h-4 relative">
                    {monthLabels.map((m) => (
                      <span
                        key={`${m.label}-${m.colIndex}`}
                        className="absolute"
                        style={{ left: `${28 + m.colIndex * 14}px` }}
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-start gap-1.5">
                    {/* Weekday Labels */}
                    <div className="grid grid-rows-7 gap-[3px] text-[9px] font-mono text-[var(--muted)] pr-1 select-none">
                      <span className="h-[11px] leading-[11px]" />
                      <span className="h-[11px] leading-[11px]">Mon</span>
                      <span className="h-[11px] leading-[11px]" />
                      <span className="h-[11px] leading-[11px]">Wed</span>
                      <span className="h-[11px] leading-[11px]" />
                      <span className="h-[11px] leading-[11px]">Fri</span>
                      <span className="h-[11px] leading-[11px]" />
                    </div>

                    {/* 52-Week Grid */}
                    <div className="flex gap-[3px]">
                      {weeks.map((week, wIdx) => (
                        <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                          {week.map((day, dIdx) =>
                            day ? (
                              <button
                                key={day.date}
                                type="button"
                                onClick={() => setSelectedDay((prev) => (prev?.date === day.date ? null : day))}
                                title={`${day.count} contribution${day.count === 1 ? '' : 's'} on ${day.date}`}
                                aria-label={`${day.count} contributions on ${day.date}`}
                                className={`w-[11px] h-[11px] rounded-[2.5px] border transition-transform hover:scale-125 ${getLevelClass(day.level)} ${
                                  selectedDay?.date === day.date ? 'ring-1 ring-[var(--text)]' : ''
                                }`}
                              />
                            ) : (
                              <span key={`empty-${wIdx}-${dIdx}`} className="w-[11px] h-[11px]" />
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)] font-mono py-3">
                Click <strong>Update Handle</strong> to load your 52-week GitHub contribution heatmap.
              </p>
            )}

            {selectedDay && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono text-[var(--muted)]">
                <span>
                  <strong className="text-[var(--text)]">{selectedDay.date}</strong>:{' '}
                  <strong className="text-[var(--accent)]">{selectedDay.count}</strong> contribution
                  {selectedDay.count === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-[11px] hover:text-[var(--text)]"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {/* Cross-reference notice */}
          <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] flex items-center gap-2.5 text-xs text-[var(--muted)] font-mono">
            <GitCommit className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>
              Every commit, repo, and contribution day—tracked in CodePulse.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
