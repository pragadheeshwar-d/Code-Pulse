import { describe, it, expect, afterEach } from 'vitest';
import { ReadCacheManager } from '../src/db/read-cache.js';

describe('ReadCacheManager (SQLite Read Cache)', () => {
  afterEach(() => {
    delete process.env.READ_CACHE_ENABLED;
  });

  it('handles cache miss, population, hit, expiration, and invalidation', () => {
    const cache = new ReadCacheManager(':memory:');
    expect(cache.get('dash:u1', 1000)).toBeNull();

    cache.set('dash:u1', 'dashboard', { solved: 523 }, 5000, 10, 1000);
    expect(cache.get<{ solved: number }>('dash:u1', 2000)).toEqual({ solved: 523 });

    // Expired at t=6000
    expect(cache.get('dash:u1', 6000)).toBeNull();

    // Category invalidation
    cache.set('dash:u2', 'dashboard', { solved: 10 }, 5000, 11, 1000);
    cache.invalidateCategory('dashboard');
    expect(cache.get('dash:u2', 1500)).toBeNull();

    const health = cache.getHealth(11);
    expect(health.status).toBe('healthy');
    expect(health.hits).toBe(1);
    expect(health.misses).toBe(3);
    expect(health.invalidations).toBe(1);
    cache.close();
  });

  it('deduplicates concurrent readThrough refreshes', async () => {
    const cache = new ReadCacheManager(':memory:');
    let loaderCalls = 0;
    const loader = async () => {
      loaderCalls++;
      await new Promise((r) => setTimeout(r, 25));
      return { rank: 42 };
    };

    const results = await Promise.all(
      Array.from({ length: 10 }, () => cache.readThrough('lb:global', 'leaderboard', 60_000, loader))
    );

    expect(loaderCalls).toBe(1);
    expect(results.every((r) => r.rank === 42)).toBe(true);
    cache.close();
  });

  it('enforces monotonic checkpoints and rejects stale sequences', () => {
    const cache = new ReadCacheManager(':memory:');
    expect(cache.advanceCheckpoint(10)).toBe(true);
    expect(cache.advanceCheckpoint(8)).toBe(false);
    expect(cache.advanceCheckpoint(10)).toBe(false);
    expect(cache.advanceCheckpoint(11)).toBe(true);
    expect(cache.getHealth(15).lag).toBe(4);
    cache.close();
  });

  it('falls back to authoritative loader when READ_CACHE_ENABLED=false', async () => {
    process.env.READ_CACHE_ENABLED = 'false';
    const cache = new ReadCacheManager(':memory:');
    let calls = 0;
    const res1 = await cache.readThrough('k1', 'dashboard', 60_000, async () => ({ v: ++calls }));
    const res2 = await cache.readThrough('k1', 'dashboard', 60_000, async () => ({ v: ++calls }));
    expect(res1.v).toBe(1);
    expect(res2.v).toBe(2);
    expect(cache.getHealth().status).toBe('disabled');
    cache.close();
  });

  it('benchmarks SQLite cache hit latency vs simulated 50ms SSH-tunnel PostgreSQL query', async () => {
    const cache = new ReadCacheManager(':memory:');
    const pgTunnelLoader = async () => {
      await new Promise((r) => setTimeout(r, 50));
      return { problemsSolved: 523, streak: 10 };
    };

    const tMissStart = performance.now();
    await cache.readThrough('bench:dash', 'dashboard', 60_000, pgTunnelLoader);
    const missMs = performance.now() - tMissStart;

    const tHitStart = performance.now();
    const hit = await cache.readThrough('bench:dash', 'dashboard', 60_000, pgTunnelLoader);
    const hitMs = performance.now() - tHitStart;

    expect(hit).toEqual({ problemsSolved: 523, streak: 10 });
    expect(hitMs).toBeLessThan(missMs);
    expect(hitMs).toBeLessThan(10);
    cache.close();
  });
});
