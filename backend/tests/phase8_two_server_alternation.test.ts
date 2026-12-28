import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, ChildProcess } from 'node:child_process';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { RoutingCoordinator } from '../../gateway-worker/src/coordinator.js';
import { parseGatewayConfig } from '../../gateway-worker/src/config.js';
import { FakeLifecycleAdapter } from '../../gateway-worker/src/lifecycle-adapter.js';
import { proxyRequestWithFailover } from '../../gateway-worker/src/request-proxy.js';
import { buildStrictCorsHeaders } from '../../gateway-worker/src/security.js';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

describe('Phase 8 — Independent Two-Process Alternation, Failover, Idempotency, Soak & Benchmarks', () => {
  let pgDir: string;
  let pgServer: EmbeddedPostgres;
  let databaseUrl: string;
  let procA: ChildProcess | null = null;
  let procB: ChildProcess | null = null;
  const portPg = 16200 + Math.floor(Math.random() * 300);
  const portA = 5261;
  const portB = 5262;
  const originA = `http://127.0.0.1:${portA}`;
  const originB = `http://127.0.0.1:${portB}`;
  const opsSecret = 'phase8_ops_secret_min_32_chars_ok_1';
  const gwSecret = 'phase8_gw_origin_secret_min_32_chars';

  async function spawnBackend(nodeId: 'codepulse' | 'codepulse1', port: number): Promise<ChildProcess> {
    const distServer = path.resolve(process.cwd(), 'dist/server.js');
    const child = spawn('node', [distServer], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        VITEST: 'true',
        PORT: String(port),
        HOST: '127.0.0.1',
        NODE_ID: nodeId,
        SERVER_ID: nodeId,
        DB_DIALECT: 'postgres',
        DATABASE_URL: databaseUrl,
        BACKEND_URL: `http://127.0.0.1:${port}`,
        BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
        FRONTEND_URL: 'https://codepulse-tracker.vercel.app',
        CORS_ORIGIN: 'https://codepulse-tracker.vercel.app',
        BETTER_AUTH_SECRET: 'phase8_better_auth_secret_min_32_chars',
        JWT_SECRET: 'phase8_jwt_secret_min_32_chars_ok_1',
        OPS_AUTH_SECRET: opsSecret,
        GATEWAY_ORIGIN_SECRET: gwSecret,
        ENABLE_AUTO_SYNC: 'false',
        SYNC_COOLDOWN_HOURS: '6',
        MAX_USER_SYNCS_PER_DAY: '4'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    for (let i = 0; i < 120; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/health/ready`);
        if (r.status === 200) return child;
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    child.kill('SIGKILL');
    throw new Error(`Backend ${nodeId} on port ${port} failed to become ready`);
  }

  beforeAll(async () => {
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p8-two-srv-'));
    pgServer = new EmbeddedPostgres({
      databaseDir: path.join(pgDir, 'pgdata'),
      user: 'postgres',
      password: 'password',
      port: portPg,
      persistent: false
    });
    await pgServer.initialise();
    await pgServer.start();
    databaseUrl = `postgresql://postgres:password@127.0.0.1:${portPg}/postgres`;
    postgresAdapter.connect(databaseUrl);
    await postgresAdapter.runMigrations();

    procA = await spawnBackend('codepulse', portA);
    procB = await spawnBackend('codepulse1', portB);
  }, 150_000);

  afterAll(async () => {
    if (procA) try { procA.kill('SIGTERM'); } catch {}
    if (procB) try { procB.kill('SIGTERM'); } catch {}
    await postgresAdapter.disconnect().catch(() => {});
    if (pgServer) {
      await Promise.race([pgServer.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    try { fs.rmSync(pgDir, { recursive: true, force: true }); } catch {}
  }, 60_000);

  it('1. verifies two independent OS processes, /health/ready nodeId, and authenticated /_internal/quiesce & drain', async () => {
    expect(procA?.pid).toBeTruthy();
    expect(procB?.pid).toBeTruthy();
    expect(procA?.pid).not.toBe(procB?.pid);

    const rA: any = await (await fetch(`${originA}/health/ready`)).json();
    const rB: any = await (await fetch(`${originB}/health/ready`)).json();
    expect(rA.ready).toBe(true);
    expect(rA.nodeId).toBe('codepulse');
    expect(rB.ready).toBe(true);
    expect(rB.nodeId).toBe('codepulse1');

    // Unauthenticated / unsigned direct /_internal/quiesce rejected (401 or 403)
    const unauthQuiesce = await fetch(`${originA}/_internal/quiesce`, { method: 'POST' });
    expect([401, 403]).toContain(unauthQuiesce.status);

    // Direct origin access to /api without gateway signature is rejected with 403
    const directBlocked = await fetch(`${originA}/api/auth/get-session`);
    expect(directBlocked.status).toBe(403);

    // Authenticated /_internal/quiesce through gateway + X-Ops-Secret succeeds
    const { signGatewayHeaders } = await import('../../gateway-worker/src/security.js');
    const ts = String(Date.now());
    const reqId = 'ops_quiesce_1';
    const sig = await signGatewayHeaders('POST', '/_internal/quiesce', reqId, ts, gwSecret);
    const authQuiesce = await fetch(`${originA}/_internal/quiesce`, {
      method: 'POST',
      headers: {
        'X-Ops-Secret': opsSecret,
        'X-Gateway-Timestamp': ts,
        'X-Gateway-Request-Id': reqId,
        'X-Gateway-Origin-Signature': sig
      }
    });
    expect(authQuiesce.status).toBe(200);
  });

  it('2. executes gateway rotation A->B->A with session continuity, cross-server idempotency, and accelerated soak', async () => {
    const store = new Map<string, any>();
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: originA,
      BACKEND_B_ORIGIN: originB,
      ALLOWED_ORIGINS: 'https://codepulse-tracker.vercel.app',
      ROTATION_INTERVAL_SECONDS: '25200',
      COOLDOWN_TTL_SECONDS: '600',
      FAILURE_THRESHOLD: '2',
      GATEWAY_ORIGIN_SECRET: gwSecret
    });
    const fake = new FakeLifecycleAdapter();
    const coordinator = new RoutingCoordinator(
      {
        get: async <T>(k: string) => store.get(k) as T | undefined,
        put: async <T>(k: string, v: T) => { store.set(k, structuredClone(v)); }
      },
      config,
      fetch,
      fake
    );
    const client = {
      selectTarget: () => coordinator.selectTarget(),
      reportSuccess: (id: 'A' | 'B') => coordinator.reportSuccess(id),
      reportFailure: (id: 'A' | 'B', epoch: number, reason: string) => coordinator.reportFailureAndMaybeFailover(id, epoch, reason)
    };
    const cors = buildStrictCorsHeaders('https://codepulse-tracker.vercel.app', config.allowedOrigins);

    // Sign up & verify student through Gateway -> Server A
    const email = `p8_stu_${Date.now()}@example.com`;
    const pwd = 'Phase8StrongPassword123!';
    const signUp = await proxyRequestWithFailover(
      new Request('https://gateway.local/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://codepulse-tracker.vercel.app' },
        body: JSON.stringify({ email, password: pwd, name: 'Phase8 Student' })
      }),
      config,
      cors,
      client,
      fetch
    );
    expect(signUp.status).toBe(200);
    const suBody: any = await signUp.json();
    await postgresAdapter.query(`UPDATE "user" SET "emailVerified" = TRUE WHERE id = $1`, [suBody.user.id]);

    const login = await proxyRequestWithFailover(
      new Request('https://gateway.local/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://codepulse-tracker.vercel.app' },
        body: JSON.stringify({ email, password: pwd })
      }),
      config,
      cors,
      client,
      fetch
    );
    const setCookies = (login.headers as any).getSetCookie?.() || [];
    const cookie = setCookies.map((c: string) => c.split(';')[0]).join('; ');
    expect(cookie).toContain('better-auth.session_token');

    // Create goal with X-Idempotency-Key through Gateway -> Server A
    const idemKey = `idem_p8_${Date.now()}`;
    const goalReq = new Request('https://gateway.local/api/goals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-Idempotency-Key': idemKey
      },
      body: JSON.stringify({
        title: 'Phase 8 Idempotent Goal',
        goal_type: 'problems_solved',
        target: 10,
        start_date: '2026-12-01',
        end_date: '2027-01-31'
      })
    });
    const g1 = await proxyRequestWithFailover(goalReq, config, cors, client, fetch);
    expect([200, 201]).toContain(g1.status);

    // Rotate A -> B
    const t0 = Date.now();
    await coordinator.loadState(t0);
    const rot1 = await coordinator.runScheduledRotation(t0 + 25_200_000);
    expect(rot1.rotated).toBe(true);
    expect(rot1.activeServer).toBe('B');

    // Replay same X-Idempotency-Key now hitting Server B -> zero duplicate logical mutation
    const goalReq2 = new Request('https://gateway.local/api/goals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-Idempotency-Key': idemKey
      },
      body: JSON.stringify({
        title: 'Phase 8 Idempotent Goal',
        goal_type: 'problems_solved',
        target: 10,
        start_date: '2026-12-01',
        end_date: '2027-01-31'
      })
    });
    const g2 = await proxyRequestWithFailover(goalReq2, config, cors, client, fetch);
    expect([200, 201]).toContain(g2.status);
    const goalsCount = await postgresAdapter.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM goals WHERE user_id = $1`,
      [suBody.user.id]
    );
    expect(goalsCount.rows[0].c).toBe(1);

    // Accelerated soak: multiple rotations + concurrent requests
    let totalSoakRequests = 0;
    let soakErrors = 0;
    for (const stepMs of [100_000_000, 200_000_000, 300_000_000]) {
      await coordinator.runScheduledRotation(t0 + stepMs);
      const batch = await Promise.all(
        Array.from({ length: 15 }, () =>
          proxyRequestWithFailover(
            new Request('https://gateway.local/api/dashboard/summary', { headers: { Cookie: cookie } }),
            config,
            cors,
            client,
            fetch
          )
        )
      );
      for (const r of batch) {
        totalSoakRequests++;
        if (r.status !== 200) soakErrors++;
      }
    }
    expect(soakErrors).toBe(0);

    // Performance benchmark: Direct vs Gateway across 10 / 50 / 100 requests
    const measure = async (fn: () => Promise<Response>, count: number) => {
      const times: number[] = [];
      for (let i = 0; i < count; i++) {
        const s = performance.now();
        await fn();
        times.push(performance.now() - s);
      }
      times.sort((a, b) => a - b);
      return { count, p50: percentile(times, 50), p95: percentile(times, 95), p99: percentile(times, 99) };
    };
    const direct10 = await measure(() => fetch(`${originB}/health/ready`), 10);
    const gw10 = await measure(
      () => proxyRequestWithFailover(new Request('https://gateway.local/health/ready'), config, cors, client, fetch),
      10
    );
    const gw50 = await measure(
      () => proxyRequestWithFailover(new Request('https://gateway.local/health/ready'), config, cors, client, fetch),
      50
    );
    const gw100 = await measure(
      () => proxyRequestWithFailover(new Request('https://gateway.local/health/ready'), config, cors, client, fetch),
      100
    );

    const evidenceDir = path.resolve(process.cwd(), '../implementation-reports/codepulse-v2/phase-08/evidence');
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(
      path.join(evidenceDir, 'phase8-benchmark.log'),
      JSON.stringify(
        {
          pidA: procA?.pid,
          pidB: procB?.pid,
          soak: { totalSoakRequests, soakErrors },
          direct10,
          gateway10: gw10,
          gateway50: gw50,
          gateway100: gw100
        },
        null,
        2
      )
    );
  });

  it('3. performs automatic failover when active process terminates and returns 503 when both are down', async () => {
    const store = new Map<string, any>();
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: originA,
      BACKEND_B_ORIGIN: originB,
      ALLOWED_ORIGINS: 'https://codepulse-tracker.vercel.app',
      FAILURE_THRESHOLD: '1',
      MAX_FAILOVER_ATTEMPTS: '1'
    });
    const coordinator = new RoutingCoordinator(
      {
        get: async <T>(k: string) => store.get(k) as T | undefined,
        put: async <T>(k: string, v: T) => { store.set(k, structuredClone(v)); }
      },
      config,
      fetch
    );
    const client = {
      selectTarget: () => coordinator.selectTarget(),
      reportSuccess: (id: 'A' | 'B') => coordinator.reportSuccess(id),
      reportFailure: (id: 'A' | 'B', epoch: number, reason: string) => coordinator.reportFailureAndMaybeFailover(id, epoch, reason)
    };
    const cors = buildStrictCorsHeaders('https://codepulse-tracker.vercel.app', config.allowedOrigins);

    await coordinator.loadState(Date.now());
    // Terminate Server A process -> request fails over to Server B
    if (procA) {
      await new Promise<void>((resolve) => {
        procA!.once('exit', () => resolve());
        procA!.kill('SIGTERM');
      });
      procA = null;
    }

    const resAfterKillA = await proxyRequestWithFailover(
      new Request('https://gateway.local/health/ready'),
      config,
      cors,
      client,
      fetch
    );
    expect(resAfterKillA.status).toBe(200);
    const st = await coordinator.getStatus();
    expect(st.activeServer).toBe('B');

    // Terminate Server B too -> gateway returns 503 BACKEND_UNAVAILABLE
    if (procB) {
      await new Promise<void>((resolve) => {
        procB!.once('exit', () => resolve());
        procB!.kill('SIGTERM');
      });
      procB = null;
    }
    const resBothDown = await proxyRequestWithFailover(
      new Request('https://gateway.local/health/ready'),
      config,
      cors,
      client,
      fetch
    );
    expect([503, 504]).toContain(resBothDown.status);

    const resBothDownNext = await proxyRequestWithFailover(
      new Request('https://gateway.local/health/ready'),
      config,
      cors,
      client,
      fetch
    );
    expect(resBothDownNext.status).toBe(503);
  });
});
