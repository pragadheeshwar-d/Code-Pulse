export type AlternationState =
  | 'PRIMARY_ACTIVE'
  | 'STANDBY_READY'
  | 'TRANSFER_REQUESTED'
  | 'PRIMARY_DRAINING'
  | 'OWNERSHIP_TRANSFERRING'
  | 'NEW_PRIMARY_VERIFYING'
  | 'NEW_PRIMARY_ACTIVE'
  | 'RECOVERY_REQUIRED'
  | 'OWNERSHIP_UNCERTAIN'
  | 'COOLDOWN';

export interface AlternationSnapshot {
  state: AlternationState;
  activePrimary: 'codepulse' | 'codepulse1';
  epoch: number;
  paused: boolean;
  primaryStartedAt: number;
  lastTransferAt: number | null;
  lastError: string | null;
}

export interface AlternationChecks {
  isStandbyHealthy: () => Promise<boolean>;
  isPostgresReachable: () => Promise<boolean>;
  transferOwnership: (from: 'codepulse' | 'codepulse1', to: 'codepulse' | 'codepulse1', epoch: number) => Promise<{ ok: boolean; newEpoch?: number; error?: string }>;
}

export class AlternationController {
  private state: AlternationState = 'PRIMARY_ACTIVE';
  private activePrimary: 'codepulse' | 'codepulse1' = 'codepulse';
  private epoch = 1;
  private paused = false;
  private primaryStartedAt: number;
  private lastTransferAt: number | null = null;
  private lastError: string | null = null;
  private readonly maxRuntimeMs: number;
  private readonly safetyBufferMs: number;
  private readonly allowAutomaticFailover: boolean;

  constructor(opts?: {
    activePrimary?: 'codepulse' | 'codepulse1';
    epoch?: number;
    primaryStartedAt?: number;
    maxRuntimeMs?: number;
    safetyBufferMs?: number;
    allowAutomaticFailover?: boolean;
  }) {
    this.activePrimary = opts?.activePrimary ?? 'codepulse';
    this.epoch = opts?.epoch ?? 1;
    this.primaryStartedAt = opts?.primaryStartedAt ?? Date.now();
    this.maxRuntimeMs = opts?.maxRuntimeMs ?? 8 * 60 * 60 * 1000;
    this.safetyBufferMs = opts?.safetyBufferMs ?? 15 * 60 * 1000;
    this.allowAutomaticFailover = opts?.allowAutomaticFailover ?? (process.env.ALLOW_AUTOMATIC_FAILOVER === 'true');
  }

  getSnapshot(): AlternationSnapshot {
    return {
      state: this.state,
      activePrimary: this.activePrimary,
      epoch: this.epoch,
      paused: this.paused,
      primaryStartedAt: this.primaryStartedAt,
      lastTransferAt: this.lastTransferAt,
      lastError: this.lastError
    };
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  shouldRotate(now = Date.now()): boolean {
    if (this.paused || this.state !== 'PRIMARY_ACTIVE') return false;
    return now - this.primaryStartedAt >= Math.max(0, this.maxRuntimeMs - this.safetyBufferMs);
  }

  async executePlannedTransfer(
    checks: AlternationChecks,
    now = Date.now()
  ): Promise<{ ok: boolean; state: AlternationState; activePrimary: 'codepulse' | 'codepulse1'; epoch: number; reason?: string }> {
    if (!this.allowAutomaticFailover) {
      return { ok: false, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch, reason: 'AUTOMATIC_FAILOVER_DISABLED' };
    }
    if (this.paused) {
      return { ok: false, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch, reason: 'SCHEDULER_PAUSED' };
    }

    const target: 'codepulse' | 'codepulse1' = this.activePrimary === 'codepulse' ? 'codepulse1' : 'codepulse';
    this.state = 'TRANSFER_REQUESTED';

    const pgOk = await checks.isPostgresReachable();
    if (!pgOk) {
      this.state = 'OWNERSHIP_UNCERTAIN';
      this.lastError = 'POSTGRES_UNAVAILABLE';
      return { ok: false, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch, reason: 'POSTGRES_UNAVAILABLE' };
    }

    const standbyOk = await checks.isStandbyHealthy();
    if (!standbyOk) {
      this.state = 'PRIMARY_ACTIVE';
      this.lastError = 'STANDBY_UNHEALTHY';
      return { ok: false, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch, reason: 'STANDBY_UNHEALTHY' };
    }

    this.state = 'PRIMARY_DRAINING';
    this.state = 'OWNERSHIP_TRANSFERRING';
    const transfer = await checks.transferOwnership(this.activePrimary, target, this.epoch);
    if (!transfer.ok || !transfer.newEpoch) {
      this.state = 'RECOVERY_REQUIRED';
      this.lastError = transfer.error || 'TRANSFER_FAILED';
      return { ok: false, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch, reason: this.lastError };
    }

    this.state = 'NEW_PRIMARY_VERIFYING';
    this.activePrimary = target;
    this.epoch = transfer.newEpoch;
    this.primaryStartedAt = now;
    this.lastTransferAt = now;
    this.lastError = null;
    this.state = 'PRIMARY_ACTIVE';
    return { ok: true, state: this.state, activePrimary: this.activePrimary, epoch: this.epoch };
  }
}
