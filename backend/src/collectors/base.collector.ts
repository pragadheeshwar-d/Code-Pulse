import { CollectorOutcome, NormalizedProfileData, PlatformType } from '../types/index.js';
import { getSyncPolicyConfig } from '../config/sync-policy.js';
import { runtimeCounters } from '../utils/runtimeMetrics.js';

export interface CollectorFetchOptions {
  syncCursor?: string | null;
}

export interface ClassifiedCollectorError {
  outcome: CollectorOutcome;
  retryable: boolean;
  retryAfterSeconds?: number;
  message: string;
}

export function classifyCollectorError(err: any): ClassifiedCollectorError {
  const rawMessage = String(err?.message || err || 'Unknown collector error');
  const lower = rawMessage.toLowerCase();
  const status = typeof err?.httpStatus === 'number' ? err.httpStatus : undefined;
  const retryAfterSeconds = typeof err?.retryAfterSeconds === 'number' ? err.retryAfterSeconds : undefined;

  if (status === 404 || /not found|does not exist/i.test(lower)) {
    return { outcome: 'ACCOUNT_NOT_FOUND', retryable: false, message: rawMessage };
  }
  if (status === 401 || status === 403 && !/rate\s*limit/i.test(lower)) {
    return { outcome: 'ACCOUNT_RESTRICTED', retryable: false, message: rawMessage };
  }
  if (status === 429 || /rate\s*limit|too many requests|429/i.test(lower)) {
    return { outcome: 'RATE_LIMITED', retryable: true, retryAfterSeconds, message: rawMessage };
  }
  if (status === 504 || /timed out|timeout|aborted/i.test(lower)) {
    return { outcome: 'TIMEOUT', retryable: true, message: rawMessage };
  }
  if ((status && status >= 500) || /network|econnreset|enotfound|fetch failed|upstream/i.test(lower)) {
    return { outcome: 'UPSTREAM_UNAVAILABLE', retryable: true, message: rawMessage };
  }
  if (/invalid|malformed|unexpected response|json/i.test(lower)) {
    return { outcome: 'INVALID_RESPONSE', retryable: false, message: rawMessage };
  }
  if (/not connected|not verified|invalid .*username/i.test(lower)) {
    return { outcome: 'PERMANENT_FAILURE', retryable: false, message: rawMessage };
  }
  return { outcome: 'UPSTREAM_UNAVAILABLE', retryable: true, message: rawMessage };
}

const ALLOWED_COLLECTOR_HOSTS = new Set([
  'leetcode.com',
  'www.leetcode.com',
  'codeforces.com',
  'www.codeforces.com',
  'www.codechef.com',
  'codechef.com',
  'www.geeksforgeeks.org',
  'geeksforgeeks.org',
  'practiceapi.geeksforgeeks.org',
  'authapi.geeksforgeeks.org',
  'atcoder.jp',
  'kenkoooo.com',
  'api.github.com',
  'github.com'
]);

function assertSafeCollectorUrl(rawUrl: string): void {
  const parsed = new URL(rawUrl);
  if (parsed.username || parsed.password) {
    throw new Error('Blocked collector URL containing embedded credentials');
  }
  const isTest = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
  if (isTest && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
    return;
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS collector URL: ${parsed.protocol}//${parsed.hostname}`);
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new Error(`Blocked non-standard port on collector URL: ${parsed.port}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_COLLECTOR_HOSTS.has(host)) {
    throw new Error(`Blocked unapproved collector destination: ${parsed.hostname}`);
  }
}

export abstract class BaseCollector {
  abstract readonly platform: PlatformType;

  abstract validateUsername(username: string): Promise<boolean>;
  abstract fetchProfile(username: string, options?: CollectorFetchOptions): Promise<NormalizedProfileData>;

  protected async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs?: number): Promise<Response> {
    assertSafeCollectorUrl(url);
    const policy = getSyncPolicyConfig();
    const effectiveTimeout = timeoutMs ?? policy.platformTimeoutMs;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      let currentUrl = url;
      for (let hops = 0; hops < 4; hops++) {
        assertSafeCollectorUrl(currentUrl);
        runtimeCounters.externalRequestsTotal++;
        const response = await fetch(currentUrl, {
          ...options,
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/html, */*',
            ...(options.headers || {})
          }
        });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) {
            clearTimeout(timeoutId);
            return response;
          }
          currentUrl = new URL(location, currentUrl).toString();
          continue;
        }
        clearTimeout(timeoutId);
        return response;
      }
      throw new Error(`Too many redirects while fetching ${url}`);
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new Error(`Request to ${url} timed out after ${effectiveTimeout}ms`);
      }
      throw err;
    }
  }

  protected async fetchWithRetry(
    url: string,
    options: RequestInit = {},
    timeoutMs?: number,
    maxRetries?: number,
    baseDelayMs?: number
  ): Promise<Response> {
    const policy = getSyncPolicyConfig();
    const effectiveTimeout = timeoutMs ?? policy.platformTimeoutMs;
    const effectiveMaxRetries = maxRetries ?? Math.max(0, policy.platformMaxAttempts - 1);
    const effectiveBaseDelay = baseDelayMs ?? policy.retryBaseDelayMs;
    const maxDelayMs = policy.retryMaxDelayMs;

    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= effectiveMaxRetries; attempt++) {
      try {
        const res = await this.fetchWithTimeout(url, options, effectiveTimeout);
        if (res.status === 429) {
          runtimeCounters.syncRateLimitResponses++;
        }
        if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
          if (attempt === effectiveMaxRetries) {
            return res;
          }
          runtimeCounters.syncRetries++;
          const retryAfter = res.headers?.get?.('Retry-After');
          const baseWait = retryAfter && !isNaN(Number(retryAfter))
            ? Math.min(Number(retryAfter) * 1000, maxDelayMs)
            : Math.min(maxDelayMs, effectiveBaseDelay * Math.pow(2, attempt));
          const jitter = baseWait * (0.75 + Math.random() * 0.5);
          await new Promise(resolve => setTimeout(resolve, Math.round(jitter)));
          continue;
        }
        return res;
      } catch (err: any) {
        lastError = err;
        const classified = classifyCollectorError(err);
        if (!classified.retryable || attempt === effectiveMaxRetries) {
          throw err;
        }
        runtimeCounters.syncRetries++;
        const baseWait = Math.min(maxDelayMs, effectiveBaseDelay * Math.pow(2, attempt));
        const jitter = baseWait * (0.75 + Math.random() * 0.5);
        await new Promise(resolve => setTimeout(resolve, Math.round(jitter)));
      }
    }
    throw lastError || new Error(`Failed to fetch ${url}`);
  }

  protected calculateStreaks(sortedDateStrings: string[]): { currentStreak: number; longestStreak: number } {
    if (sortedDateStrings.length === 0) return { currentStreak: 0, longestStreak: 0 };

    const uniqueSorted = Array.from(new Set(sortedDateStrings)).sort();
    let longest = 0;
    let tempStreak = 0;
    let prevDate: Date | null = null;

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    for (const dateStr of uniqueSorted) {
      const curDate = new Date(dateStr + 'T00:00:00Z');
      if (prevDate) {
        const diffDays = Math.round((curDate.getTime() - prevDate.getTime()) / 86400000);
        if (diffDays === 1) {
          tempStreak++;
        } else if (diffDays > 1) {
          tempStreak = 1;
        }
      } else {
        tempStreak = 1;
      }
      if (tempStreak > longest) longest = tempStreak;
      prevDate = curDate;
    }

    const lastDate = uniqueSorted[uniqueSorted.length - 1];
    const current = (lastDate === todayStr || lastDate === yesterdayStr) ? tempStreak : 0;

    return { currentStreak: current, longestStreak: longest };
  }
}
