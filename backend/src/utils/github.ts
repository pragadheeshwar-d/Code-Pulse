export interface GitHubContributionDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface GitHubContributionsData {
  totalContributions: number;
  days: GitHubContributionDay[];
}

export interface GitHubUserProfile {
  login: string;
  html_url?: string;
  public_repos?: number;
  followers?: number;
  following?: number;
  public_gists?: number;
  avatar_url?: string;
  bio?: string | null;
}

export type GitHubFetchResult =
  | { ok: true; data: GitHubUserProfile }
  | {
      ok: false;
      httpStatus: 404 | 429 | 502 | 504;
      code: string;
      error: string;
      retryAfterSeconds?: number;
    };

const GITHUB_TIMEOUT_MS = 8000;

function parseRetryAfterSeconds(headers: Headers): number | undefined {
  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    const parsed = Number(retryAfter);
    if (Number.isFinite(parsed) && parsed > 0) return Math.ceil(parsed);
  }
  const reset = headers.get('x-ratelimit-reset');
  if (reset) {
    const resetEpoch = Number(reset);
    if (Number.isFinite(resetEpoch)) {
      const diff = Math.ceil(resetEpoch - Date.now() / 1000);
      if (diff > 0) return diff;
    }
  }
  return undefined;
}

function isRateLimitResponse(status: number, headers: Headers, bodyMessage: string): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  const remaining = headers.get('x-ratelimit-remaining');
  if (remaining !== null && remaining.trim() === '0') return true;
  if (headers.get('retry-after')) return true;
  return /rate\s*limit/i.test(bodyMessage);
}

/**
 * Fetches a public GitHub user profile with timeout, safe JSON/shape validation,
 * and accurate distinction between 404 (not found), 429/403 rate limits, 403 forbidden,
 * 5xx upstream failures, and 504 timeouts.
 */
export async function fetchGitHubUserProfile(username: string): Promise<GitHubFetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers: {
        'User-Agent': 'CodePulse-App',
        'Accept': 'application/vnd.github.v3+json'
      },
      signal: controller.signal
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        ok: false,
        httpStatus: 504,
        code: 'GITHUB_TIMEOUT',
        error: 'GitHub API request timed out'
      };
    }
    return {
      ok: false,
      httpStatus: 502,
      code: 'GITHUB_NETWORK_ERROR',
      error: 'Unable to reach GitHub API'
    };
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let bodyMessage = '';
    try {
      const errBody = (await res.json()) as any;
      if (errBody && typeof errBody.message === 'string') {
        bodyMessage = errBody.message;
      }
    } catch {
      // Ignore non-JSON error body
    }

    if (res.status === 404) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'GITHUB_USER_NOT_FOUND',
        error: `GitHub user "${username}" not found`
      };
    }

    if (isRateLimitResponse(res.status, res.headers, bodyMessage)) {
      return {
        ok: false,
        httpStatus: 429,
        code: 'GITHUB_RATE_LIMIT',
        error: 'GitHub API rate limit exceeded. Please try again later.',
        retryAfterSeconds: parseRetryAfterSeconds(res.headers)
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        httpStatus: 502,
        code: 'GITHUB_UPSTREAM_FORBIDDEN',
        error: 'GitHub API rejected the request (403 Forbidden)'
      };
    }

    return {
      ok: false,
      httpStatus: 502,
      code: 'GITHUB_UPSTREAM_ERROR',
      error: `GitHub API returned an upstream error (${res.status})`
    };
  }

  let data: any;
  try {
    data = await res.json();
  } catch {
    return {
      ok: false,
      httpStatus: 502,
      code: 'GITHUB_INVALID_JSON',
      error: 'Received invalid JSON from GitHub API'
    };
  }

  if (!data || typeof data !== 'object' || typeof data.login !== 'string' || !data.login.trim()) {
    return {
      ok: false,
      httpStatus: 502,
      code: 'GITHUB_INVALID_RESPONSE',
      error: 'Unexpected response format from GitHub API'
    };
  }

  return { ok: true, data: data as GitHubUserProfile };
}

/**
 * Fetches a user's public 52-week GitHub contribution calendar.
 * Non-fatal: returns null if GitHub's contributions fragment is unavailable.
 */
export async function fetchGitHubContributions(
  username: string
): Promise<GitHubContributionsData | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS);

  try {
    const res = await fetch(
      `https://github.com/users/${encodeURIComponent(username)}/contributions`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CodePulse/1.0',
          'Accept': 'text/html'
        },
        signal: controller.signal
      }
    );
    if (!res.ok) return null;

    const html = await res.text();
    const tooltipCounts = new Map<string, number>();
    const tipRegex = /<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/gi;
    for (const m of html.matchAll(tipRegex)) {
      const id = m[1];
      const text = m[2].trim();
      const numMatch = text.match(/^(\d+)\s+contribution/i);
      tooltipCounts.set(id, numMatch ? parseInt(numMatch[1], 10) : 0);
    }

    const days: GitHubContributionDay[] = [];
    const cellRegex = /<td[^>]*class="[^"]*ContributionCalendar-day[^"]*"[^>]*>/gi;
    for (const m of html.matchAll(cellRegex)) {
      const tag = m[0];
      const dateMatch = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
      const levelMatch = tag.match(/data-level="([0-4])"/);
      const idMatch = tag.match(/id="([^"]+)"/);
      if (!dateMatch) continue;

      const date = dateMatch[1];
      const level = (levelMatch ? Number(levelMatch[1]) : 0) as 0 | 1 | 2 | 3 | 4;
      const tipCount = idMatch ? tooltipCounts.get(idMatch[1]) : undefined;
      const count = tipCount !== undefined ? tipCount : level > 0 ? level : 0;

      days.push({ date, count, level });
    }

    if (days.length === 0) return null;
    days.sort((a, b) => a.date.localeCompare(b.date));

    const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
    const parsedTotal = totalMatch
      ? parseInt(totalMatch[1].replace(/,/g, ''), 10)
      : days.reduce((sum, d) => sum + d.count, 0);

    return {
      totalContributions: Number.isFinite(parsedTotal) ? parsedTotal : days.reduce((sum, d) => sum + d.count, 0),
      days
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
