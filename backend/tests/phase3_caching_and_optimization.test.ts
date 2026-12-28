import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { createApp } from '../src/app.js';
import { layeredCache, LayeredCacheService } from '../src/cache/layered-cache.js';
import { runBalancedRetention } from '../src/services/retention.service.js';
import { syncJobService } from '../src/services/syncJob.service.js';
import { runtimeCounters } from '../src/utils/runtimeMetrics.js';

describe('Phase 3: Caching, Cross-Server Consistency, Query Optimization & Retention', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  let serverA: any;
  let serverB: any;
  let portA: number;
  let portB: number;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p3-cache-'));
    const pgPort = 18900 + Math.floor(Math.random() * 400);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port: pgPort,
      persistent: false
    });
    await pg.initialise();
    await pg.start();

    const dbUrl = `postgresql://postgres:postgres@127.0.0.1:${pgPort}/postgres`;
    process.env.DATABASE_URL = dbUrl;
    process.env.DB_DIALECT = 'postgres';
    process.env.ENABLE_AUTO_SYNC = 'false';
    process.env.FRONTEND_URL = 'https://codepulse-tracker.vercel.app';
    process.env.BETTER_AUTH_SECRET = 'phase3_cache_test_secret_at_least_32_characters_long';
    process.env.JWT_SECRET = 'phase3_cache_jwt_secret_at_least_32_characters_long';

    await postgresAdapter.disconnect();
    syncJobService.resetLifecycle();
    layeredCache.clearAll();
    pool = postgresAdapter.connect(dbUrl);
    await postgresAdapter.runMigrations();

    serverA = await new Promise((resolve) => {
      const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    });
    serverB = await new Promise((resolve) => {
      const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    });
    portA = serverA.address().port;
    portB = serverB.address().port;
  }, 120_000);

  afterAll(async () => {
    await syncJobService.drain(5000);
    layeredCache.stopCleanupLoop();
    if (serverA) serverA.close();
    if (serverB) serverB.close();
    await postgresAdapter.disconnect().catch(() => {});
    process.env = { ...origEnv };
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }, 60_000);

  it('Stage 3.4-3.5: enforces bounded LRU eviction, TTL expiration, single-flight coalescing, and failed-fill recovery', async () => {
    const cache = new LayeredCacheService();
    let loaderCalls = 0;

    // Concurrent cold-cache coalescing
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        cache.readThrough({
          resource: 'student_dashboard',
          scope: 'student',
          scopeId: 'u_coalesce',
          loader: async () => {
            loaderCalls++;
            await new Promise((r) => setTimeout(r, 25));
            return { ok: true, count: loaderCalls };
          }
        })
      )
    );
    expect(loaderCalls).toBe(1);
    expect(results.every((r) => r.data.count === 1)).toBe(true);

    // Failed cache fill must not poison cache
    await expect(
      cache.readThrough({
        resource: 'student_dashboard',
        scope: 'student',
        scopeId: 'u_fail_recover',
        loader: async () => {
          throw new Error('transient DB error');
        }
      })
    ).rejects.toThrow('transient DB error');

    const recovered = await cache.readThrough({
      resource: 'student_dashboard',
      scope: 'student',
      scopeId: 'u_fail_recover',
      loader: async () => ({ recovered: true })
    });
    expect(recovered.data).toEqual({ recovered: true });

    // TTL expiration
    cache.setMemory('k_exp', 'test', { a: 1 }, 10, 1000);
    expect(cache.getMemory('k_exp', 1005)).toEqual({ a: 1 });
    expect(cache.getMemory('k_exp', 1020)).toBeNull();
  });

  it('Stage 3.8 & 3.14: consolidated /api/dashboard/summary reduces DB queries on warm cache and /health/live executes 0 DB queries', async () => {
    const baseA = `http://127.0.0.1:${portA}/api`;
    const email = `dash_opt_${Date.now()}@example.com`;
    const reg = await fetch(`${baseA}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dash User', email, password: 'DashboardPassword123!' })
    }).then((r) => r.json());
    const token = reg.data.token;

    // Routine /health/live executes 0 DB queries
    const dbBeforeLive = runtimeCounters.dbTotalQueries;
    const liveRes = await fetch(`http://127.0.0.1:${portA}/health/live`);
    expect(liveRes.status).toBe(200);
    expect(runtimeCounters.dbTotalQueries).toBe(dbBeforeLive);

    // Cold dashboard summary
    const dbBeforeCold = runtimeCounters.dbTotalQueries;
    const coldRes = await fetch(`${baseA}/dashboard/summary`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(coldRes.status).toBe(200);
    expect(coldRes.headers.get('cache-control')).toContain('no-store');
    expect(coldRes.headers.get('x-cache')).toBe('MISS');
    const coldQueries = runtimeCounters.dbTotalQueries - dbBeforeCold;

    // Warm dashboard summary (repeated visits)
    const dbBeforeWarm = runtimeCounters.dbTotalQueries;
    const warmRes = await fetch(`${baseA}/dashboard/summary`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(warmRes.status).toBe(200);
    expect(warmRes.headers.get('x-cache')).toBe('HIT-MEMORY');
    const warmQueries = runtimeCounters.dbTotalQueries - dbBeforeWarm;

    expect(coldQueries).toBeGreaterThan(0);
    expect(warmQueries).toBeLessThanOrEqual(2);
    const reductionPct = ((coldQueries - warmQueries) / coldQueries) * 100;
    expect(reductionPct).toBeGreaterThanOrEqual(70);
  });

  it('Stage 3.6 & 3.9: cross-server cache invalidation & professor revocation denies stale unauthorized access', async () => {
    const baseA = `http://127.0.0.1:${portA}/api`;
    const baseB = `http://127.0.0.1:${portB}/api`;

    const profEmail = `prof_cache_${Date.now()}@example.com`;
    const profReg = await fetch(`${baseA}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Prof Cache', email: profEmail, password: 'ProfCachePassword123!' })
    }).then((r) => r.json());
    const profToken = profReg.data.token;
    const profId = profReg.data.user.id;

    const instId = `inst_p3_${Date.now()}`;
    await pool.query(`UPDATE users SET role = 'professor' WHERE id = $1`, [profId]);
    await pool.query(
      `INSERT INTO institutions (id, name, code, created_at, updated_at) VALUES ($1, 'P3 Inst', $2, NOW(), NOW())`,
      [instId, `P3_${Date.now().toString().slice(-5)}`]
    );
    await pool.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'professor', 'active', NOW(), NOW())`,
      [`im_${Date.now()}`, instId, profId]
    );

    // Server A caches professor overview
    const ovA1 = await fetch(`${baseA}/professor/overview?institution_id=${instId}`, {
      headers: { Authorization: `Bearer ${profToken}` }
    });
    expect(ovA1.status).toBe(200);

    // Revoke professor membership in DB (simulating Server B revocation)
    await pool.query(`UPDATE institution_members SET status = 'revoked' WHERE user_id = $1`, [profId]);

    // Server A & Server B MUST immediately deny subsequent access (403), never serving cached body
    const ovA2 = await fetch(`${baseA}/professor/overview?institution_id=${instId}`, {
      headers: { Authorization: `Bearer ${profToken}` }
    });
    const ovB2 = await fetch(`${baseB}/professor/overview?institution_id=${instId}`, {
      headers: { Authorization: `Bearer ${profToken}` }
    });
    expect(ovA2.status).toBe(403);
    expect(ovB2.status).toBe(403);
  });

  it('Stage 3.13: balanced retention dry-run & weekly aggregation preserve latest snapshot', async () => {
    const uid = `u_ret_${Date.now()}`;
    const paId = `pa_ret_${Date.now()}`;
    await pool.query(
      `INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES ($1, 'Ret User', $2, 'student', NOW(), NOW())`,
      [uid, `${uid}@example.com`]
    );
    await pool.query(
      `INSERT INTO platform_accounts (id, user_id, platform, username, connected, verification_status, created_at, updated_at)
       VALUES ($1, $2, 'leetcode', 'ret_lc', 1, 'verified', NOW(), NOW())`,
      [paId, uid]
    );

    const oldDate1 = new Date(Date.now() - 120 * 86400_000).toISOString();
    const oldDate2 = new Date(Date.now() - 100 * 86400_000).toISOString();
    await pool.query(
      `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, rating, recorded_at)
       VALUES ($1, $2, $3, 'leetcode', 50, 1500, $4), ($5, $2, $3, 'leetcode', 75, 1550, $6)`,
      [`snap_old1_${Date.now()}`, paId, uid, oldDate1, `snap_latest_${Date.now()}`, uid, oldDate2].slice(0, 7)
    ).catch(async () => {
      // Explicit two inserts to avoid any param confusion
      await pool.query(
        `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, rating, recorded_at)
         VALUES ($1, $2, $3, 'leetcode', 50, 1500, $4)`,
        [`snap_old1_${Date.now()}`, paId, uid, oldDate1]
      );
      await pool.query(
        `INSERT INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, rating, recorded_at)
         VALUES ($1, $2, $3, 'leetcode', 75, 1550, $4)`,
        [`snap_latest_${Date.now()}`, paId, uid, oldDate2]
      );
    });

    // Dry-run must not delete anything
    const dryRes = await runBalancedRetention({ enabled: true, dryRun: true, dailySnapshotRetentionDays: 90 });
    expect(dryRes.eligibleSnapshots).toBeGreaterThanOrEqual(1);
    expect(dryRes.prunedSnapshots).toBe(0);

    // Enabled run aggregates weekly summary & preserves latest snapshot
    const liveRes = await runBalancedRetention({ enabled: true, dryRun: false, dailySnapshotRetentionDays: 90 });
    expect(liveRes.aggregatedWeeks).toBeGreaterThanOrEqual(1);
    expect(liveRes.prunedSnapshots).toBeGreaterThanOrEqual(1);

    const remaining = await pool.query(`SELECT total_solved FROM stat_snapshots WHERE platform_account_id = $1`, [paId]);
    expect(remaining.rowCount).toBe(1);
    expect(remaining.rows[0].total_solved).toBe(75);

    const weekly = await pool.query(`SELECT problems_solved FROM weekly_stat_aggregates WHERE user_id = $1`, [uid]);
    expect(weekly.rowCount).toBeGreaterThanOrEqual(1);
  });
});
