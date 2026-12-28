import { describe, it, expect } from 'vitest';
import { RoutingCoordinator } from '../src/coordinator.js';
import { parseGatewayConfig } from '../src/config.js';
import { FakeLifecycleAdapter, ManualLifecycleAdapter } from '../src/lifecycle-adapter.js';
import type { GatewayState } from '../src/types.js';

function createMemoryStorage(initial?: GatewayState) {
  const map = new Map<string, any>();
  if (initial) map.set('gateway_state_v1', initial);
  let lastAlarm: number | null = null;
  return {
    get: async <T>(k: string) => map.get(k) as T | undefined,
    put: async <T>(k: string, v: T) => {
      map.set(k, structuredClone(v));
    },
    setAlarm: async (ts: number) => {
      lastAlarm = ts;
    },
    getAlarm: () => lastAlarm
  };
}

describe('Phase 8 — Lifecycle Adapters, Crash Recovery & Shared DB Outage Protection', () => {
  const baseEnv = {
    BACKEND_A_ORIGIN: 'https://a.example.com',
    BACKEND_B_ORIGIN: 'https://b.example.com',
    ROTATION_INTERVAL_SECONDS: '25200',
    COOLDOWN_TTL_SECONDS: '600',
    FAILURE_THRESHOLD: '2'
  };

  it('1. executes planned A->B->A rotation with FakeLifecycleAdapter and preserves active server on standby start failure', async () => {
    const storage = createMemoryStorage();
    const fake = new FakeLifecycleAdapter();
    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ready: true, dbConnected: true }), { status: 200 });
    const coord = new RoutingCoordinator(storage, parseGatewayConfig(baseEnv), okFetch, fake);

    const t0 = 1_700_000_000_000;
    await coord.loadState(t0);

    // Standby start failure must NOT stop active server A
    fake.failStartFor.add('B');
    const failedRot = await coord.runScheduledRotation(t0 + 25_200_000);
    expect(failedRot.rotated).toBe(false);
    expect(failedRot.activeServer).toBe('A');
    expect(fake.calls.some((c) => c.op === 'stop' && c.serverId === 'A')).toBe(false);

    // Fix B and rotate A -> B
    fake.failStartFor.delete('B');
    const rotB = await coord.runScheduledRotation(t0 + 25_200_000);
    expect(rotB.rotated).toBe(true);
    expect(rotB.activeServer).toBe('B');
    expect(fake.states.B).toBe('RUNNING');
    expect(fake.states.A).toBe('OFFLINE');

    // Advance past UTC midnight quota reset & interval, rotate B -> A
    const rotA = await coord.runScheduledRotation(t0 + 100_000_000);
    expect(rotA).toEqual({ rotated: true, activeServer: 'A', reason: 'ROTATED' });
  });

  it('2. recovers safely from coordinator crashes at pre-switch and post-switch stages', async () => {
    const config = parseGatewayConfig(baseEnv);
    const okFetch: typeof fetch = async () => new Response(JSON.stringify({ ready: true }), { status: 200 });

    // Pre-switch crash during VERIFYING_READINESS keeps A active
    const coordPreInit = new RoutingCoordinator(createMemoryStorage(), config, okFetch);
    const preState = await coordPreInit.loadState(1000);
    preState.activeTransition = {
      transitionId: 'tr_pre',
      stage: 'VERIFYING_READINESS',
      fromServer: 'A',
      toServer: 'B',
      trigger: 'scheduled',
      startedAt: 1000,
      updatedAt: 1000
    };
    const storagePre = createMemoryStorage(preState);
    const coordPre = new RoutingCoordinator(storagePre, config, okFetch);
    const recoveredPre = await coordPre.loadState(2000);
    expect(recoveredPre.activeServer).toBe('A');
    expect(recoveredPre.activeTransition?.stage).toBe('FAILED');

    // Post-switch crash during STOPPING_OLD keeps B active and settles A into COOLDOWN
    const postState = structuredClone(preState);
    postState.activeServer = 'B';
    postState.routingEpoch = 2;
    postState.activeTransition = {
      transitionId: 'tr_post',
      stage: 'STOPPING_OLD',
      fromServer: 'A',
      toServer: 'B',
      trigger: 'scheduled',
      startedAt: 1000,
      updatedAt: 1000
    };
    const storagePost = createMemoryStorage(postState);
    const coordPost = new RoutingCoordinator(storagePost, config, okFetch);
    const recoveredPost = await coordPost.loadState(2000);
    expect(recoveredPost.activeServer).toBe('B');
    expect(recoveredPost.servers.A.status).toBe('COOLDOWN');
    expect(recoveredPost.activeTransition?.stage).toBe('COMPLETED');
  });

  it('3. prevents A->B->A flapping on shared database outage and respects pause/disabled automation flags', async () => {
    const dbDownFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ready: false, dbConnected: false }), { status: 503 });

    const coord = new RoutingCoordinator(createMemoryStorage(), parseGatewayConfig(baseEnv), dbDownFetch);
    const t0 = 1_700_000_000_000;
    await coord.loadState(t0);
    await coord.reportFailureAndMaybeFailover('A', 1, 'HTTP_503', t0 + 10);
    const res = await coord.reportFailureAndMaybeFailover('A', 1, 'HTTP_503', t0 + 20);
    expect(res.switched).toBe(false);
    const state = await coord.getStatus(t0 + 30);
    expect(state.sharedDbDegraded).toBe(true);
    expect(state.activeServer).toBeNull();

    // Respects ROTATION_ENABLED=false & pause
    const disabledCoord = new RoutingCoordinator(
      createMemoryStorage(),
      parseGatewayConfig({ ...baseEnv, ROTATION_ENABLED: 'false', FAILOVER_ENABLED: 'false' }),
      async () => new Response(JSON.stringify({ ready: true }), { status: 200 }),
      new ManualLifecycleAdapter()
    );
    await disabledCoord.loadState(t0);
    const r = await disabledCoord.runScheduledRotation(t0 + 30_000_000);
    expect(r.rotated).toBe(false);
    expect(r.reason).toBe('ROTATION_DISABLED');
    expect(disabledCoord.getCapabilities().automationMode).toBe('manual');
  });

  it('4. recovers deterministically at every material transition stage (pre-switch and post-switch)', async () => {
    const config = parseGatewayConfig(baseEnv);
    const okFetch: typeof fetch = async () => new Response(JSON.stringify({ ready: true }), { status: 200 });

    for (const stage of ['CHECKING_ELIGIBILITY', 'STARTING_STANDBY', 'VERIFYING_READINESS', 'QUIESCING_WORKER'] as const) {
      const initCoord = new RoutingCoordinator(createMemoryStorage(), config, okFetch);
      const st = await initCoord.loadState(1000);
      st.activeTransition = {
        transitionId: `tr_${stage}`,
        stage,
        fromServer: 'A',
        toServer: 'B',
        trigger: 'scheduled',
        startedAt: 1000,
        updatedAt: 1000
      };
      const coord = new RoutingCoordinator(createMemoryStorage(st), config, okFetch);
      const rec = await coord.loadState(2000);
      expect(rec.activeServer).toBe('A');
      expect(rec.activeTransition?.stage).toBe('FAILED');
    }

    for (const stage of ['SWITCHING_ROUTING', 'DRAINING_OLD', 'STOPPING_OLD'] as const) {
      const initCoord = new RoutingCoordinator(createMemoryStorage(), config, okFetch);
      const st = await initCoord.loadState(1000);
      st.activeServer = 'B';
      st.routingEpoch = 2;
      st.activeTransition = {
        transitionId: `tr_${stage}`,
        stage,
        fromServer: 'A',
        toServer: 'B',
        trigger: 'scheduled',
        startedAt: 1000,
        updatedAt: 1000
      };
      const coord = new RoutingCoordinator(createMemoryStorage(st), config, okFetch);
      const rec = await coord.loadState(2000);
      expect(rec.activeServer).toBe('B');
      expect(rec.servers.A.status).toBe('COOLDOWN');
      expect(rec.activeTransition?.stage).toBe('COMPLETED');
    }
  });
});
