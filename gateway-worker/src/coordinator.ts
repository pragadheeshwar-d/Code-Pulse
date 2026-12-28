import type { GatewayConfig, GatewayEnv, GatewayState, ServerId, TransitionStage } from './types.js';
import { parseGatewayConfig } from './config.js';
import { checkServerReadiness } from './health-check.js';
import { accrueRuntimeMs, isServerRuntimeEligible } from './runtime-budget.js';
import { isCircuitEligible, recordServerFailure, recordServerSuccess } from './circuit-breaker.js';
import { applyTransition, createInitialGatewayState, getStandbyServerId, isStandbyEligible } from './rotation.js';
import {
  HttpLifecycleAdapter,
  ManualLifecycleAdapter,
  type ProviderLifecycleAdapter
} from './lifecycle-adapter.js';

const STATE_KEY = 'gateway_state_v1';

export class RoutingCoordinator {
  private state: GatewayState | null = null;
  private readonly lifecycle: ProviderLifecycleAdapter;

  constructor(
    private readonly storage: {
      get: <T>(key: string) => Promise<T | undefined>;
      put: <T>(key: string, val: T) => Promise<void>;
      setAlarm?: (scheduledTime: number) => Promise<void>;
    },
    private readonly config: GatewayConfig,
    private readonly fetchFn: typeof fetch = fetch,
    lifecycleAdapter?: ProviderLifecycleAdapter
  ) {
    this.lifecycle =
      lifecycleAdapter ||
      (config.serverLifecycleMode === 'http_adapter' && config.lifecycleApiUrl
        ? new HttpLifecycleAdapter(config.lifecycleApiUrl, config.lifecycleApiToken || '', config.healthCheckTimeoutMs, fetchFn)
        : new ManualLifecycleAdapter());
  }

  async loadState(now = Date.now()): Promise<GatewayState> {
    if (this.state) return this.state;
    const stored = await this.storage.get<GatewayState>(STATE_KEY);
    if (stored && stored.schemaVersion === 1) {
      this.state = stored;
      await this.recoverInterruptedTransition(stored, now);
      return stored;
    }
    const initial = createInitialGatewayState(this.config, now);
    this.state = initial;
    await this.persist(initial);
    return initial;
  }

  /**
   * Coordinator crash recovery (Stage 8.11):
   * Inspects durable activeTransition stage without blindly replaying or stopping a newer active server.
   */
  private async recoverInterruptedTransition(state: GatewayState, now: number): Promise<void> {
    const t = state.activeTransition;
    if (!t || t.stage === 'IDLE' || t.stage === 'COMPLETED' || t.stage === 'FAILED') return;

    const preSwitchStages: TransitionStage[] = ['CHECKING_ELIGIBILITY', 'STARTING_STANDBY', 'VERIFYING_READINESS', 'QUIESCING_WORKER'];
    if (preSwitchStages.includes(t.stage)) {
      // Routing was never switched; restore active server status and clear incomplete transition
      if (state.activeServer) {
        state.servers[state.activeServer].status = 'ACTIVE';
      }
      state.activeTransition = { ...t, stage: 'FAILED', updatedAt: now, error: `RECOVERED_PRE_SWITCH:${t.stage}` };
      await this.persist(state);
      return;
    }

    // Post-switch stages (SWITCHING_ROUTING, DRAINING_OLD, STOPPING_OLD): routing already moved to toServer.
    // Never stop the currently active server; only settle the old server if it is not activeServer.
    if (t.fromServer && t.fromServer !== state.activeServer) {
      state.servers[t.fromServer].status = 'COOLDOWN';
      state.servers[t.fromServer].cooldownUntil = state.servers[t.fromServer].cooldownUntil || now + this.config.cooldownTtlMs;
    }
    state.activeTransition = { ...t, stage: 'COMPLETED', updatedAt: now };
    await this.persist(state);
  }

  private async persist(state: GatewayState): Promise<void> {
    this.state = state;
    await this.storage.put(STATE_KEY, state);
    if (this.storage.setAlarm && state.nextRotationAt) {
      await this.storage.setAlarm(state.nextRotationAt);
    }
  }

  getOriginForServer(id: ServerId | null): string {
    if (id === 'A') return this.config.serverAOrigin;
    if (id === 'B') return this.config.serverBOrigin;
    return '';
  }

  async selectTarget(now = Date.now()): Promise<{
    serverId: ServerId | null;
    origin: string;
    epoch: number;
    maintenanceMode: boolean;
    retryAfterSeconds: number;
  }> {
    const state = await this.loadState(now);
    if (state.maintenanceMode) {
      return { serverId: null, origin: '', epoch: state.routingEpoch, maintenanceMode: true, retryAfterSeconds: 60 };
    }

    if (state.activeServer) {
      const cur = state.servers[state.activeServer];
      accrueRuntimeMs(cur, this.config, now);
      if (!isServerRuntimeEligible(cur, this.config, now) || !isCircuitEligible(cur, now)) {
        const standbyId = getStandbyServerId(state.activeServer);
        if (isStandbyEligible(state, standbyId, this.config, now)) {
          const readiness = await checkServerReadiness(this.getOriginForServer(standbyId), this.config.healthCheckTimeoutMs, this.fetchFn);
          state.servers[standbyId].lastHealthCheckAt = now;
          if (readiness.ok) {
            applyTransition(state, standbyId, 'Active server ineligible or budget exhausted', 'quota', this.config, now, true);
          }
        }
      }
      await this.persist(state);
    }

    if (!state.activeServer || !isCircuitEligible(state.servers[state.activeServer], now)) {
      return {
        serverId: null,
        origin: '',
        epoch: state.routingEpoch,
        maintenanceMode: false,
        retryAfterSeconds: Math.ceil(this.config.cooldownTtlMs / 1000)
      };
    }

    return {
      serverId: state.activeServer,
      origin: this.getOriginForServer(state.activeServer),
      epoch: state.routingEpoch,
      maintenanceMode: false,
      retryAfterSeconds: 0
    };
  }

  async reportSuccess(serverId: ServerId, now = Date.now()): Promise<void> {
    const state = await this.loadState(now);
    state.metrics.totalRequests += 1;
    state.metrics.successfulRequests += 1;
    recordServerSuccess(state.servers[serverId], now);
    await this.persist(state);
  }

  async reportFailureAndMaybeFailover(
    failedServerId: ServerId,
    expectedEpoch: number,
    reason: string,
    now = Date.now()
  ): Promise<{ switched: boolean; newServerId: ServerId | null; newOrigin: string; epoch: number }> {
    const state = await this.loadState(now);
    state.metrics.totalRequests += 1;
    state.metrics.failedRequests += 1;

    // Concurrent failover deduplication: if another request already rotated epoch, do not rotate again
    if (state.routingEpoch !== expectedEpoch || state.activeServer !== failedServerId) {
      state.metrics.deduplicatedFailovers += 1;
      await this.persist(state);
      return {
        switched: state.activeServer !== null && state.activeServer !== failedServerId,
        newServerId: state.activeServer,
        newOrigin: this.getOriginForServer(state.activeServer),
        epoch: state.routingEpoch
      };
    }

    const opened = recordServerFailure(state.servers[failedServerId], reason, this.config, now);
    if (!opened) {
      await this.persist(state);
      return { switched: false, newServerId: failedServerId, newOrigin: this.getOriginForServer(failedServerId), epoch: state.routingEpoch };
    }

    if (!this.config.failoverEnabled) {
      await this.persist(state);
      return { switched: false, newServerId: null, newOrigin: '', epoch: state.routingEpoch };
    }

    const standbyId = getStandbyServerId(failedServerId);
    if (!isStandbyEligible(state, standbyId, this.config, now)) {
      await this.persist(state);
      return { switched: false, newServerId: null, newOrigin: '', epoch: state.routingEpoch };
    }

    const standbyOrigin = this.getOriginForServer(standbyId);
    const readiness = await checkServerReadiness(standbyOrigin, this.config.healthCheckTimeoutMs, this.fetchFn);
    state.servers[standbyId].lastHealthCheckAt = now;
    if (!readiness.ok) {
      // Do not oscillate A->B->A if standby is also unhealthy (e.g., shared Neon outage)
      if (readiness.reason === 'DB_UNAVAILABLE') {
        state.sharedDbDegraded = true;
      }
      recordServerFailure(state.servers[standbyId], readiness.reason || 'STANDBY_UNREADY', this.config, now);
      applyTransition(state, null, `Both servers unavailable (${reason}; standby: ${readiness.reason})`, 'failover', this.config, now, false);
      await this.persist(state);
      return { switched: false, newServerId: null, newOrigin: '', epoch: state.routingEpoch };
    }

    state.sharedDbDegraded = false;
    applyTransition(state, standbyId, `Failover from ${failedServerId}: ${reason}`, 'failover', this.config, now, true);
    await this.persist(state);
    return { switched: true, newServerId: standbyId, newOrigin: standbyOrigin, epoch: state.routingEpoch };
  }

  async runScheduledRotation(now = Date.now()): Promise<{ rotated: boolean; activeServer: ServerId | null; reason: string }> {
    const state = await this.loadState(now);
    if (state.maintenanceMode) {
      return { rotated: false, activeServer: state.activeServer, reason: 'MAINTENANCE_MODE' };
    }
    if (state.rotationPaused) {
      return { rotated: false, activeServer: state.activeServer, reason: 'ROTATION_PAUSED' };
    }
    if (this.config.rotationEnabled === false || this.config.rotationMode === 'failover_only') {
      return { rotated: false, activeServer: state.activeServer, reason: 'ROTATION_DISABLED' };
    }
    if (state.nextRotationAt && now < state.nextRotationAt) {
      return { rotated: false, activeServer: state.activeServer, reason: 'ROTATION_INTERVAL_NOT_REACHED' };
    }
    const currentId = state.activeServer || 'A';
    const standbyId = getStandbyServerId(currentId);
    if (!isStandbyEligible(state, standbyId, this.config, now)) {
      return { rotated: false, activeServer: state.activeServer, reason: 'STANDBY_INELIGIBLE' };
    }

    const transitionId = `rot_${now}_${state.routingEpoch + 1}`;
    state.activeTransition = {
      transitionId,
      stage: 'STARTING_STANDBY',
      fromServer: currentId,
      toServer: standbyId,
      trigger: 'scheduled',
      startedAt: now,
      updatedAt: now
    };
    if (this.lifecycle.getCapabilities().supportsStart) {
      state.servers[standbyId].status = 'STARTING';
      await this.persist(state);
      const startRes = await this.lifecycle.startServer(standbyId);
      if (!startRes.ok) {
        state.servers[standbyId].status = startRes.state === 'RATE_LIMITED' ? 'COOLDOWN' : 'UNHEALTHY';
        state.activeTransition = { ...state.activeTransition, stage: 'FAILED', updatedAt: Date.now(), error: startRes.reason || 'START_FAILED' };
        await this.persist(state);
        return { rotated: false, activeServer: state.activeServer, reason: startRes.reason || 'STANDBY_START_FAILED' };
      }
    }

    state.activeTransition = { ...state.activeTransition, stage: 'VERIFYING_READINESS', updatedAt: Date.now() };
    const readiness = await checkServerReadiness(this.getOriginForServer(standbyId), this.config.healthCheckTimeoutMs, this.fetchFn);
    state.servers[standbyId].lastHealthCheckAt = now;
    if (!readiness.ok) {
      state.activeTransition = { ...state.activeTransition, stage: 'FAILED', updatedAt: Date.now(), error: readiness.reason || 'READINESS_FAILED' };
      await this.persist(state);
      return { rotated: false, activeServer: state.activeServer, reason: `STANDBY_NOT_READY:${readiness.reason}` };
    }

    state.activeTransition = { ...state.activeTransition, stage: 'SWITCHING_ROUTING', updatedAt: Date.now() };
    applyTransition(state, standbyId, `Scheduled rotation (${currentId} -> ${standbyId})`, 'scheduled', this.config, now, true);

    if (this.lifecycle.getCapabilities().supportsStop && currentId !== state.activeServer) {
      state.activeTransition = { ...state.activeTransition, stage: 'STOPPING_OLD', updatedAt: Date.now() };
      await this.lifecycle.stopServer(currentId).catch(() => {});
    }
    state.activeTransition = { ...state.activeTransition, stage: 'COMPLETED', updatedAt: Date.now() };
    await this.persist(state);
    return { rotated: true, activeServer: standbyId, reason: 'ROTATED' };
  }

  async manualRotate(targetServer?: ServerId, reason = 'Manual operator rotation', now = Date.now()): Promise<GatewayState> {
    const state = await this.loadState(now);
    const nextId: ServerId = targetServer || getStandbyServerId(state.activeServer);
    const readiness = await checkServerReadiness(this.getOriginForServer(nextId), this.config.healthCheckTimeoutMs, this.fetchFn);
    state.servers[nextId].lastHealthCheckAt = now;
    if (!readiness.ok) {
      throw new Error(`Standby server ${nextId} failed readiness: ${readiness.reason}`);
    }
    applyTransition(state, nextId, reason, 'manual', this.config, now, false);
    state.activeTransition = {
      transitionId: `man_${now}_${state.routingEpoch}`,
      stage: 'COMPLETED',
      fromServer: getStandbyServerId(nextId),
      toServer: nextId,
      trigger: 'manual',
      startedAt: now,
      updatedAt: now
    };
    await this.persist(state);
    return state;
  }

  async setRotationPaused(paused: boolean, now = Date.now()): Promise<GatewayState> {
    const state = await this.loadState(now);
    state.rotationPaused = paused;
    state.updatedAt = now;
    await this.persist(state);
    return state;
  }

  getCapabilities() {
    return this.lifecycle.getCapabilities();
  }

  async setMaintenanceMode(enabled: boolean, now = Date.now()): Promise<GatewayState> {
    const state = await this.loadState(now);
    state.maintenanceMode = enabled;
    state.updatedAt = now;
    await this.persist(state);
    return state;
  }

  async getStatus(now = Date.now()): Promise<GatewayState> {
    const state = await this.loadState(now);
    if (state.activeServer) {
      accrueRuntimeMs(state.servers[state.activeServer], this.config, now);
    }
    return state;
  }
}

export class RoutingCoordinatorDO {
  private readonly coordinator: RoutingCoordinator;

  constructor(state: DurableObjectState, env: GatewayEnv) {
    const config = parseGatewayConfig(env);
    this.coordinator = new RoutingCoordinator(state.storage, config);
  }

  async alarm(): Promise<void> {
    await this.coordinator.runScheduledRotation();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/internal/select') {
        return Response.json(await this.coordinator.selectTarget());
      }
      if (url.pathname === '/internal/success') {
        const body = (await request.json()) as { serverId: ServerId };
        await this.coordinator.reportSuccess(body.serverId);
        return Response.json({ ok: true });
      }
      if (url.pathname === '/internal/failure') {
        const body = (await request.json()) as { serverId: ServerId; epoch: number; reason: string };
        return Response.json(await this.coordinator.reportFailureAndMaybeFailover(body.serverId, body.epoch, body.reason));
      }
      if (url.pathname === '/internal/rotate/scheduled') {
        return Response.json(await this.coordinator.runScheduledRotation());
      }
      if (url.pathname === '/internal/rotate/manual') {
        const body = (await request.json().catch(() => ({}))) as { target?: ServerId; reason?: string };
        return Response.json(await this.coordinator.manualRotate(body.target, body.reason));
      }
      if (url.pathname === '/internal/maintenance') {
        const body = (await request.json()) as { enabled: boolean };
        return Response.json(await this.coordinator.setMaintenanceMode(Boolean(body.enabled)));
      }
      if (url.pathname === '/internal/rotation/pause') {
        const body = (await request.json().catch(() => ({}))) as { paused?: boolean };
        return Response.json(await this.coordinator.setRotationPaused(body.paused !== false));
      }
      if (url.pathname === '/internal/capabilities') {
        return Response.json(this.coordinator.getCapabilities());
      }
      if (url.pathname === '/internal/status') {
        return Response.json(await this.coordinator.getStatus());
      }
      return Response.json({ error: 'Not found' }, { status: 404 });
    } catch (err: any) {
      return Response.json({ error: err?.message || 'Coordinator error' }, { status: 500 });
    }
  }
}
