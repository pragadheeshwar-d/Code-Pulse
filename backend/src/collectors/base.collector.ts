import { NormalizedProfileData, PlatformType } from '../types/index.js';

export interface CollectorFetchOptions {
  syncCursor?: string | null;
}

export abstract class BaseCollector {
  abstract readonly platform: PlatformType;

  abstract validateUsername(username: string): Promise<boolean>;
  abstract fetchProfile(username: string, options?: CollectorFetchOptions): Promise<NormalizedProfileData>;

  protected async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json, text/html, */*',
          ...(options.headers || {})
        }
      });
      clearTimeout(timeoutId);
      return response;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
  }

  protected async fetchWithRetry(
    url: string,
    options: RequestInit = {},
    timeoutMs = 12000,
    maxRetries = 3,
    baseDelayMs = 400
  ): Promise<Response> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await this.fetchWithTimeout(url, options, timeoutMs);
        if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
          if (attempt === maxRetries) {
            return res;
          }
          const retryAfter = res.headers?.get?.('Retry-After');
          const retryMs = retryAfter && !isNaN(Number(retryAfter))
            ? Math.min(Number(retryAfter) * 1000, 5000)
            : baseDelayMs * Math.pow(2, attempt);
          await new Promise(resolve => setTimeout(resolve, retryMs));
          continue;
        }
        return res;
      } catch (err: any) {
        lastError = err;
        if (attempt === maxRetries) {
          throw err;
        }
        await new Promise(resolve => setTimeout(resolve, baseDelayMs * Math.pow(2, attempt)));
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
