import { BaseCollector, CollectorFetchOptions } from './base.collector.js';
import { NormalizedActivity, NormalizedProfileData } from '../types/index.js';
import { fetchGitHubContributions, fetchGitHubUserProfile } from '../utils/github.js';

export class GitHubCollector extends BaseCollector {
  readonly platform = 'github' as const;

  async validateUsername(username: string): Promise<boolean> {
    const clean = username.trim().replace(/^@+/, '');
    if (!clean || !/^[a-zA-Z0-9-]{1,39}$/.test(clean)) {
      return false;
    }
    const res = await fetchGitHubUserProfile(clean);
    return res.ok;
  }

  async fetchProfile(username: string, _options?: CollectorFetchOptions): Promise<NormalizedProfileData> {
    const clean = username.trim().replace(/^@+/, '');
    if (!clean || !/^[a-zA-Z0-9-]{1,39}$/.test(clean)) {
      throw new Error(`Invalid GitHub username '${username}'.`);
    }

    const profileRes = await fetchGitHubUserProfile(clean);
    if (!profileRes.ok) {
      const err: any = new Error(profileRes.error);
      err.httpStatus = profileRes.httpStatus;
      err.code = profileRes.code;
      err.retryAfterSeconds = profileRes.retryAfterSeconds;
      throw err;
    }

    let contributionsTotal = 0;
    let activities: NormalizedActivity[] = [];
    let currentStreak = 0;
    let longestStreak = 0;
    let activeDays = 0;
    let contributionsAvailable = false;

    try {
      const contrib = await fetchGitHubContributions(clean);
      if (contrib) {
        contributionsAvailable = true;
        contributionsTotal = contrib.totalContributions;
        const activeDates: string[] = [];
        for (const day of contrib.days) {
          if (day.count > 0) {
            activeDates.push(day.date);
            activities.push({
              platform: 'github',
              activity_date: day.date,
              problems_solved: 0,
              submissions: day.count,
              metadata: { level: day.level, type: 'github_contribution' }
            });
          }
        }
        activeDays = activeDates.length;
        const streaks = this.calculateStreaks(activeDates);
        currentStreak = streaks.currentStreak;
        longestStreak = streaks.longestStreak;
      }
    } catch {
      contributionsAvailable = false;
    }

    // GitHub tracks engineering contributions and repositories, NOT competitive-programming solved problems.
    return {
      platform: 'github',
      username: profileRes.data.login || clean,
      profile_url: profileRes.data.html_url || `https://github.com/${clean}`,
      total_solved: 0,
      easy_solved: 0,
      medium_solved: 0,
      hard_solved: 0,
      rating: null,
      rank: null,
      current_streak: currentStreak,
      longest_streak: longestStreak,
      total_submissions: contributionsTotal,
      active_days: activeDays,
      recent_problems: [],
      contests: [],
      activities,
      data_completeness: {
        metricScope: 'contributions_only',
        problems_supported: false,
        contributions_supported: contributionsAvailable
      },
      raw_metadata: {
        metricScope: 'contributions_only',
        publicRepos: profileRes.data.public_repos ?? null,
        followers: profileRes.data.followers ?? null,
        following: profileRes.data.following ?? null,
        publicGists: profileRes.data.public_gists ?? null,
        totalContributions: contributionsAvailable ? contributionsTotal : null
      }
    };
  }
}
