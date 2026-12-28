import { PlatformType } from '../types/index.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { isPostgresEnabled } from '../db/postgres-fencing.js';
import { runtimeCounters } from '../utils/runtimeMetrics.js';

export type CircuitState = 'closed' | 'open' | 'half_open';

interface LocalCircuitEntry {
  state: CircuitState;
  failureCount: number;
  openedAt: number | null;
  retryAfterUntil: number | null;
  halfOpenInFlight: boolean;
}

const DEFAULT_FAILURE_THRESHOLD = Math.max(2, Number(process.env.SYNC_CIRCUIT_BREAKER_THRESHOLD || 5));
const DEFAULT_COOLDOWN_MS = Math.max(5000, Number(process.env.SYNC_CIRCUIT_BREAKER_COOLDOWN_MS || 60000));

export class PlatformCircuitBreaker {
  private readonly circuits = new Map<PlatformType, LocalCircuitEntry>();

  private getOrCreate(platform: PlatformType): LocalCircuitEntry {
    let entry = this.circuits.get(platform);
    if (!entry) {
      entry = {
        state: 'closed',
        failureCount: 0,
        openedAt: null,
        retryAfterUntil: null,
        halfOpenInFlight: false
      };
      this.circuits.set(platform, entry);
    }
    return entry;
  }

  async canExecute(platform: PlatformType, now = Date.now()): Promise<{ allowed: boolean; retryAfterSeconds?: number; state: CircuitState }> {
    const entry = this.getOrCreate(platform);

    // Check shared PostgreSQL circuit state if local is closed (supports server alternation)
    if (entry.state === 'closed' && isPostgresEnabled() && postgresAdapter.isConnected()) {
      try {
        const res = await postgresAdapter.query<{
          state: CircuitState;
          retry_after_until: string | null;
        }>(
          `SELECT state, retry_after_until FROM platform_circuit_breakers WHERE platform = $1`,
          [platform]
        );
        const row = res.rows[0];
        if (row && row.retry_after_until) {
          const untilMs = new Date(row.retry_after_until).getTime();
          if (untilMs > now) {
            entry.state = 'open';
            entry.retryAfterUntil = untilMs;
            return {
              allowed: false,
              retryAfterSeconds: Math.max(1, Math.ceil((untilMs - now) / 1000)),
              state: 'open'
            };
          }
        }
      } catch {
        // Non-fatal: fall back to local state
      }
    }

    if (entry.state === 'open') {
      const until = entry.retryAfterUntil ?? (entry.openedAt ? entry.openedAt + DEFAULT_COOLDOWN_MS : 0);
      if (now < until) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((until - now) / 1000)),
          state: 'open'
        };
      }
      // Transition to half-open for a single probe
      if (!entry.halfOpenInFlight) {
        entry.state = 'half_open';
        entry.halfOpenInFlight = true;
        runtimeCounters.circuitBreakerTransitions++;
        return { allowed: true, state: 'half_open' };
      }
      return { allowed: false, retryAfterSeconds: 5, state: 'half_open' };
    }

    if (entry.state === 'half_open') {
      if (entry.halfOpenInFlight) {
        return { allowed: false, retryAfterSeconds: 5, state: 'half_open' };
      }
      entry.halfOpenInFlight = true;
      return { allowed: true, state: 'half_open' };
    }

    return { allowed: true, state: 'closed' };
  }

  async recordSuccess(platform: PlatformType): Promise<void> {
    const entry = this.getOrCreate(platform);
    const prevState = entry.state;
    entry.state = 'closed';
    entry.failureCount = 0;
    entry.openedAt = null;
    entry.retryAfterUntil = null;
    entry.halfOpenInFlight = false;

    if (prevState !== 'closed') {
      runtimeCounters.circuitBreakerTransitions++;
      await this.persistState(platform, entry);
    }
  }

  async recordFailure(platform: PlatformType, options?: { retryAfterSeconds?: number; transient?: boolean }): Promise<void> {
    const entry = this.getOrCreate(platform);
    entry.halfOpenInFlight = false;
    if (options?.transient === false) {
      // Permanent per-user error (e.g., 404 user not found) does not trip the global platform circuit breaker
      return;
    }

    entry.failureCount += 1;
    const now = Date.now();
    const shouldOpen =
      entry.state === 'half_open' ||
      Boolean(options?.retryAfterSeconds && options.retryAfterSeconds > 0) ||
      entry.failureCount >= DEFAULT_FAILURE_THRESHOLD;

    if (shouldOpen) {
      const prevState = entry.state;
      entry.state = 'open';
      entry.openedAt = now;
      const waitMs = options?.retryAfterSeconds
        ? Math.min(300_000, Math.max(1000, options.retryAfterSeconds * 1000))
        : DEFAULT_COOLDOWN_MS;
      entry.retryAfterUntil = now + waitMs;
      if (prevState !== 'open') {
        runtimeCounters.circuitBreakerTransitions++;
      }
      await this.persistState(platform, entry);
    }
  }

  private async persistState(platform: PlatformType, entry: LocalCircuitEntry): Promise<void> {
    if (!isPostgresEnabled() || !postgresAdapter.isConnected()) return;
    try {
      await postgresAdapter.query(
        `INSERT INTO platform_circuit_breakers (platform, state, failure_count, retry_after_until, opened_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (platform) DO UPDATE SET
           state = EXCLUDED.state,
           failure_count = EXCLUDED.failure_count,
           retry_after_until = EXCLUDED.retry_after_until,
           opened_at = EXCLUDED.opened_at,
           updated_at = NOW()`,
        [
          platform,
          entry.state,
          entry.failureCount,
          entry.retryAfterUntil ? new Date(entry.retryAfterUntil).toISOString() : null,
          entry.openedAt ? new Date(entry.openedAt).toISOString() : null
        ]
      );
    } catch {
      // Non-fatal
    }
  }

  reset(platform?: PlatformType): void {
    if (platform) {
      this.circuits.delete(platform);
    } else {
      this.circuits.clear();
    }
  }
}

export const platformCircuitBreaker = new PlatformCircuitBreaker();
