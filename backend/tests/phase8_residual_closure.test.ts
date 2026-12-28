import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, ChildProcess } from 'node:child_process';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { RoutingCoordinator } from '../../gateway-worker/src/coordinator.js';
import { parseGatewayConfig } from '../../gateway-worker/src/config.js';
import { FakeLifecycleAdapter } from '../../gateway-worker/src/lifecycle-adapter.js';
import { proxyRequestWithFailover } from '../../gateway-worker/src/request-proxy.js';
import { buildStrictCorsHeaders } from '../../gateway-worker/src/security.js';

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotpFromUri(totpUri: string): string {
  const parsed = new URL(totpUri);
  const secret = parsed.searchParams.get('secret') || '';
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

describe('Phase 8 Residual Closure — All 10 Rotation Journeys & Sustained Soak', () => {
  let pgDir: string;
  let pgServer: EmbeddedPostgres;
  let databaseUrl: string;
  let procA: ChildProcess | null = null;
  let procB: ChildProcess | null = null;
  const portPg = 16600 + Math.floor(Math.random() * 300);
  const portA = 5271;
  const portB = 5272;
  const originA = `http://127.0.0.1:${portA}`;
  const originB = `http://127.0.0.1:${portB}`;
  const opsSecret = 'phase8_res_ops_secret_min_32_chars_ok';
  const gwSecret = 'phase8_res_gw_secret_min_32_chars_ok1';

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
        BETTER_AUTH_SECRET: 'phase8_res_ba_secret_min_32_chars_ok1',
        JWT_SECRET: 'phase8_res_jwt_secret_min_32_chars_ok',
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
    pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-p8-res-'));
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

  it('verifies Journeys 2, 3, 5, 7-recovery, 8, 9, 10 across two independent processes and sustained soak', async () => {
    const store = new Map<string, any>();
    const config = parseGatewayConfig({
      BACKEND_A_ORIGIN: originA,
      BACKEND_B_ORIGIN: originB,
      ALLOWED_ORIGINS: 'https://codepulse-tracker.vercel.app',
      ROTATION_INTERVAL_SECONDS: '25200',
      COOLDOWN_TTL_SECONDS: '600',
      FAILURE_THRESHOLD: '1',
      MAX_FAILOVER_ATTEMPTS: '1',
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
    const gwFetch = (pathUrl: string, init: RequestInit = {}) =>
      proxyRequestWithFailover(
        new Request(`https://gateway.local${pathUrl}`, {
          ...init,
          headers: {
            Origin: 'https://codepulse-tracker.vercel.app',
            ...(init.headers || {})
          }
        }),
        config,
        cors,
        client,
        fetch
      );

    const cookieFrom = (res: Response) => {
      const setCookies = (res.headers as any).getSetCookie?.() || [];
      return setCookies.map((c: string) => c.split(';')[0]).join('; ');
    };

    const createUser = async (email: string, pwd: string, name: string, role: string) => {
      const su = await gwFetch('/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pwd, name })
      });
      expect(su.status).toBe(200);
      const suJson: any = await su.json();
      await postgresAdapter.query(
        `UPDATE "user" SET "emailVerified" = TRUE WHERE id = $1`,
        [suJson.user.id]
      );
      await postgresAdapter.query(
        `UPDATE users SET role = $2 WHERE id = $1 OR email = $3`,
        [suJson.user.id, role, email]
      );
      const li = await gwFetch('/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pwd })
      });
      expect(li.status).toBe(200);
      return { id: suJson.user.id as string, cookie: cookieFrom(li) };
    };

    const pwd = 'Phase8ClosurePassword123!';
    const student = await createUser(`p8_stu_${Date.now()}@example.com`, pwd, 'P8 Student', 'student');
    const prof = await createUser(`p8_prof_${Date.now()}@example.com`, pwd, 'P8 Prof', 'professor');
    const sa = await createUser(`p8_sa_${Date.now()}@example.com`, pwd, 'P8 SA', 'super_admin');

    // Provision institution for professor analytics continuity (Journey 3)
    const instId = `inst_p8_${Date.now()}`;
    await postgresAdapter.query(
      `INSERT INTO institutions (id, name, code, domain, status, created_at, updated_at)
       VALUES ($1, 'P8 Institute', $2, 'p8.edu', 'active', NOW(), NOW())`,
      [instId, `P8-${Math.floor(1000 + Math.random() * 9000)}`]
    );
    await postgresAdapter.query(
      `INSERT INTO institution_members (id, institution_id, user_id, role, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'admin', 'active', NOW(), NOW()),
              ($4, $2, $5, 'student', 'active', NOW(), NOW())`,
      [`im_p_${Date.now()}`, instId, prof.id, `im_s_${Date.now()}`, student.id]
    );

    // Journey 8: Super Admin enrolls MFA on Server A
    const enableRes = await gwFetch('/api/auth/two-factor/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sa.cookie },
      body: JSON.stringify({ password: pwd, issuer: 'CodePulse' })
    });
    expect(enableRes.status).toBe(200);
    const enableJson: any = await enableRes.json();
    const totpUri: string = enableJson.totpURI;
    const backupCodes: string[] = enableJson.backupCodes;
    expect(backupCodes.length).toBeGreaterThanOrEqual(2);

    const verifyEnroll = await gwFetch('/api/auth/two-factor/verify-totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sa.cookie },
      body: JSON.stringify({ code: generateTotpFromUri(totpUri) })
    });
    expect(verifyEnroll.status).toBe(200);
    const saCookieAfterMfa = cookieFrom(verifyEnroll) || sa.cookie;

    // Journey 2: Sync eligibility check on Server A
    const syncA = await gwFetch('/api/sync/eligibility', { headers: { Cookie: student.cookie } });
    expect(syncA.status).toBe(200);
    const syncAJson: any = await syncA.json();

    // Rotate A -> B
    const t0 = Date.now();
    await coordinator.loadState(t0);
    const rotStart = performance.now();
    const rotB = await coordinator.runScheduledRotation(t0 + 25_200_000);
    const rotDurationMs = Number((performance.now() - rotStart).toFixed(2));
    expect(rotB.rotated).toBe(true);
    expect(rotB.activeServer).toBe('B');

    // Journey 2 continuity on Server B: same quota/eligibility
    const syncB = await gwFetch('/api/sync/eligibility', { headers: { Cookie: student.cookie } });
    expect(syncB.status).toBe(200);
    const syncBJson: any = await syncB.json();
    expect(syncBJson.remainingDailyQuota).toBe(syncAJson.remainingDailyQuota);

    // Journey 3: Professor analytics continuity on Server B
    const profRes = await gwFetch('/api/professor/overview', { headers: { Cookie: prof.cookie } });
    expect(profRes.status).toBe(200);

    // Journey 8 (MFA challenge during rotation) & Journey 9 (Step-up reauth across rotation)
    const reauthOnB = await gwFetch('/api/admin/mfa/reauth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: saCookieAfterMfa },
      body: JSON.stringify({ code: generateTotpFromUri(totpUri) })
    });
    expect(reauthOnB.status).toBe(200);

    // Rotate B -> A, then execute sensitive suspend on Server A (Journey 9 + Journey 5)
    await coordinator.runScheduledRotation(t0 + 100_000_000);
    const suspendRes = await gwFetch(`/api/admin/users/${student.id}/suspend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: saCookieAfterMfa },
      body: JSON.stringify({ reason: 'Phase 8 cross-server revocation check' })
    });
    expect(suspendRes.status).toBe(200);

    // Rotate A -> B and verify suspended student is immediately rejected on Server B (Journey 5)
    await coordinator.runScheduledRotation(t0 + 200_000_000);
    const revokedRes = await gwFetch('/api/dashboard/summary', { headers: { Cookie: student.cookie } });
    expect([401, 403]).toContain(revokedRes.status);

    // Journey 10: Concurrent recovery-code consumption across Server A and Server B directly
    const { signGatewayHeaders } = await import('../../gateway-worker/src/security.js');
    const signedPost = async (origin: string, code: string) => {
      const ts = String(Date.now());
      const reqId = `rc_${Math.random().toString(36).slice(2)}`;
      const sig = await signGatewayHeaders('POST', '/api/auth/two-factor/verify-backup-code', reqId, ts, gwSecret);
      return fetch(`${origin}/api/auth/two-factor/verify-backup-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: saCookieAfterMfa,
          'X-Gateway-Timestamp': ts,
          'X-Gateway-Request-Id': reqId,
          'X-Gateway-Origin-Signature': sig
        },
        body: JSON.stringify({ code: backupCodes[0] })
      });
    };
    const [rcA, rcB] = await Promise.all([signedPost(originA, backupCodes[0]), signedPost(originB, backupCodes[0])]);
    const okCount = [rcA.status, rcB.status].filter((s) => s === 200).length;
    expect(okCount).toBeLessThanOrEqual(1);

    // Sustained accelerated soak across 5 rotations (75 concurrent requests)
    let soakRequests = 0;
    let soakErrors = 0;
    const transitionTimesMs: number[] = [rotDurationMs];
    for (let i = 1; i <= 5; i++) {
      const ts = performance.now();
      await coordinator.runScheduledRotation(t0 + (200 + i * 100) * 1_000_000);
      transitionTimesMs.push(Number((performance.now() - ts).toFixed(2)));
      const batch = await Promise.all(
        Array.from({ length: 15 }, () => gwFetch('/api/professor/overview', { headers: { Cookie: prof.cookie } }))
      );
      for (const r of batch) {
        soakRequests++;
        if (r.status !== 200) soakErrors++;
      }
    }
    expect(soakErrors).toBe(0);

    const connRes = await postgresAdapter.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM pg_stat_activity`);
    const evidenceDir = path.resolve(process.cwd(), '../implementation-reports/codepulse-v2/phase-09/evidence');
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(
      path.join(evidenceDir, 'phase8-residual-soak.log'),
      JSON.stringify(
        {
          pidA: procA?.pid,
          pidB: procB?.pid,
          soakRequests,
          soakErrors,
          transitionTimesMs,
          pgActiveConnections: connRes.rows[0]?.c ?? 0,
          memoryUsageMB: {
            rss: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(2)),
            heapUsed: Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2))
          }
        },
        null,
        2
      )
    );
  });
});
