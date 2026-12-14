import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getDb } from '../db/database.js';
import { initializeReplicationSchema } from '../db/replication.js';
import { hasIncompleteRecoveryMarker } from '../db/snapshot.js';

const execFileAsync = promisify(execFile);

export interface WakeResult {
  ok: boolean;
  action: 'already_running' | 'woke' | 'resumed' | 'direct_http' | 'cooldown_blocked' | 'failed';
  machineState: string | null;
  cooldownUntil: string | null;
  durationMs: number;
  detail: string;
}

export interface IdleReadinessCheck {
  eligible: boolean;
  reasons: string[];
  idleDurationMs: number;
  idleTimeoutMs: number;
}

export interface StandbyHealth {
  role: string;
  standbyState: 'active_syncing' | 'idle_ready_for_suspend' | 'suspended' | 'recovering' | 'primary_active';
  autoSuspendEnabled: boolean;
  idleTimeoutSeconds: number;
  batchSize: number;
  maxRetries: number;
  retryBaseMs: number;
  activeReplicationTransactions: number;
  unappliedBatchCount: number;
  snapshotRestoreActive: boolean;
  recoveryTaskRunning: boolean;
  ownershipTransitionInProgress: boolean;
  lastActivityAt: string | null;
  lastAckSentAt: string | null;
  lastWakeResult: WakeResult | null;
  lastSuspensionResult: string | null;
  idleReadiness: IdleReadinessCheck;
}

export class StandbyLifecycleManager {
  private activeReplicationTransactions = 0;
  private unappliedBatchCount = 0;
  private snapshotRestoreActive = false;
  private recoveryTaskRunning = false;
  private ownershipTransitionInProgress = false;
  private lastActivityAt: number = Date.now();
  private lastAckSentAt: string | null = null;
  private lastWakeResult: WakeResult | null = null;
  private lastSuspensionResult: string | null = null;
  private standbyState: StandbyHealth['standbyState'] =
    process.env.NODE_ROLE === 'standby' ? 'idle_ready_for_suspend' : 'primary_active';
  private suspendTimer: NodeJS.Timeout | null = null;

  public get autoSuspendEnabled(): boolean {
    return process.env.STANDBY_AUTO_SUSPEND !== 'false';
  }

  public get idleTimeoutMs(): number {
    return Math.max(100, Number(process.env.STANDBY_IDLE_TIMEOUT_SECONDS || 120) * 1000);
  }

  public get batchSize(): number {
    return Math.min(500, Math.max(1, Number(process.env.STANDBY_SYNC_BATCH_SIZE || 100)));
  }

  public get maxRetries(): number {
    return Math.max(1, Number(process.env.STANDBY_SYNC_MAX_RETRIES || 5));
  }

  public get retryBaseMs(): number {
    return Math.max(50, Number(process.env.STANDBY_SYNC_RETRY_BASE_MS || 2000));
  }

  public startIdleMonitor(): void {
    if (this.suspendTimer || process.env.NODE_ROLE !== 'standby') return;
    const checkMs = Math.min(5000, Math.max(100, Math.floor(this.idleTimeoutMs / 2)));
    this.suspendTimer = setInterval(() => {
      void this.checkAndEnterIdleSuspension();
    }, checkMs);
  }

  public stopIdleMonitor(): void {
    if (this.suspendTimer) {
      clearInterval(this.suspendTimer);
      this.suspendTimer = null;
    }
  }

  public beginReplicationTransaction(batchCount = 1): void {
    this.activeReplicationTransactions += 1;
    this.unappliedBatchCount += batchCount;
    this.lastActivityAt = Date.now();
    this.standbyState = 'active_syncing';
  }

  public endReplicationTransaction(ackSent: boolean): void {
    this.activeReplicationTransactions = Math.max(0, this.activeReplicationTransactions - 1);
    this.unappliedBatchCount = 0;
    this.lastActivityAt = Date.now();
    if (ackSent) {
      this.lastAckSentAt = new Date().toISOString();
    }
  }

  public setSnapshotRestoreActive(active: boolean): void {
    this.snapshotRestoreActive = active;
    this.lastActivityAt = Date.now();
    if (active) this.standbyState = 'recovering';
  }

  public setRecoveryTaskRunning(running: boolean): void {
    this.recoveryTaskRunning = running;
    this.lastActivityAt = Date.now();
    if (running) this.standbyState = 'recovering';
  }

  public setOwnershipTransitionInProgress(inProgress: boolean): void {
    this.ownershipTransitionInProgress = inProgress;
    this.lastActivityAt = Date.now();
  }

  public evaluateIdleReadiness(dbPath = process.env.DATABASE_PATH || ''): IdleReadinessCheck {
    const reasons: string[] = [];
    if (this.activeReplicationTransactions > 0) reasons.push('ACTIVE_REPLICATION_TRANSACTION');
    if (this.unappliedBatchCount > 0) reasons.push('UNAPPLIED_BATCH_EVENTS');
    if (this.snapshotRestoreActive) reasons.push('SNAPSHOT_RESTORE_ACTIVE');
    if (this.recoveryTaskRunning) reasons.push('RECOVERY_TASK_RUNNING');
    if (this.ownershipTransitionInProgress) reasons.push('OWNERSHIP_TRANSITION_IN_PROGRESS');
    if (hasIncompleteRecoveryMarker(dbPath)) reasons.push('INCOMPLETE_RECOVERY_MARKER');

    try {
      const db = getDb();
      initializeReplicationSchema(db);
      const state = db.prepare('SELECT applied_sequence FROM replication_state WHERE id = 1').get() as {
        applied_sequence: number;
      };
      if (Number(state?.applied_sequence || 0) > 0 && !this.lastAckSentAt) {
        reasons.push('ACK_NOT_SENT');
      }
    } catch {
      reasons.push('CHECKPOINT_UNVERIFIED');
    }

    const idleDurationMs = Date.now() - this.lastActivityAt;
    if (idleDurationMs < this.idleTimeoutMs) {
      reasons.push('IDLE_TIMEOUT_NOT_ELAPSED');
    }

    return {
      eligible: reasons.length === 0,
      reasons,
      idleDurationMs,
      idleTimeoutMs: this.idleTimeoutMs
    };
  }

  public async checkAndEnterIdleSuspension(): Promise<boolean> {
    if (process.env.NODE_ROLE !== 'standby' || !this.autoSuspendEnabled) return false;
    const check = this.evaluateIdleReadiness();
    if (!check.eligible) return false;

    this.standbyState = 'idle_ready_for_suspend';
    this.lastSuspensionResult = `idle_ready_at_${new Date().toISOString()}`;
    return true;
  }

  /**
   * Server A -> Server B on-demand wake-up integration.
   * Uses the verified InstaBox CLI (`instabox get` / `instabox wake`) when
   * STANDBY_WAKE_MODE=instabox-cli, a custom wake webhook when STANDBY_WAKE_MODE=webhook,
   * or direct HTTP readiness probe otherwise.
   */
  public async ensureStandbyAwake(peerUrl: string, timeoutMs = 45000): Promise<WakeResult> {
    const start = Date.now();
    const wakeMode = process.env.STANDBY_WAKE_MODE || 'direct';
    const machineId = process.env.STANDBY_MACHINE_ID || 'codepulse1';

    if (wakeMode === 'instabox-cli') {
      try {
        const { stdout } = await execFileAsync('instabox', ['get', machineId, '--json'], {
          timeout: 10000
        });
        const info = JSON.parse(stdout) as { state?: string; cooldownUntil?: string | null };
        const state = info.state || null;
        if (state === 'running') {
          this.lastWakeResult = {
            ok: true,
            action: 'already_running',
            machineState: state,
            cooldownUntil: null,
            durationMs: Date.now() - start,
            detail: 'Standby machine already running'
          };
          return this.lastWakeResult;
        }
        if (info.cooldownUntil && new Date(info.cooldownUntil).getTime() > Date.now()) {
          this.lastWakeResult = {
            ok: false,
            action: 'cooldown_blocked',
            machineState: state,
            cooldownUntil: info.cooldownUntil,
            durationMs: Date.now() - start,
            detail: `Standby in InstaBox cooldown until ${info.cooldownUntil}`
          };
          return this.lastWakeResult;
        }
        await execFileAsync('instabox', ['wake', machineId], { timeout: timeoutMs });
        this.lastWakeResult = {
          ok: true,
          action: 'woke',
          machineState: 'running',
          cooldownUntil: null,
          durationMs: Date.now() - start,
          detail: 'Standby machine woken via instabox wake'
        };
        return this.lastWakeResult;
      } catch (err: any) {
        this.lastWakeResult = {
          ok: false,
          action: 'failed',
          machineState: null,
          cooldownUntil: null,
          durationMs: Date.now() - start,
          detail: err?.message ? String(err.message) : 'InstaBox wake failed'
        };
        return this.lastWakeResult;
      }
    }

    if (wakeMode === 'webhook' && process.env.STANDBY_WAKE_URL) {
      try {
        const res = await fetch(process.env.STANDBY_WAKE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ machineId, reason: 'pending_outbox_events' }),
          signal: AbortSignal.timeout(Math.min(timeoutMs, 10000))
        });
        if (!res.ok) {
          throw new Error(`WAKE_WEBHOOK_HTTP_${res.status}`);
        }
        this.lastWakeResult = {
          ok: true,
          action: 'woke',
          machineState: 'running',
          cooldownUntil: null,
          durationMs: Date.now() - start,
          detail: 'Standby woken via wake webhook'
        };
        return this.lastWakeResult;
      } catch (err: any) {
        this.lastWakeResult = {
          ok: false,
          action: 'failed',
          machineState: null,
          cooldownUntil: null,
          durationMs: Date.now() - start,
          detail: err?.message ? String(err.message) : 'Wake webhook failed'
        };
        return this.lastWakeResult;
      }
    }

    // Direct HTTP probe (InstaBox published ports wake sub-secondly on HTTP traffic)
    try {
      const res = await fetch(`${peerUrl.replace(/\/+$/, '')}/health/standby`, {
        method: 'GET',
        signal: AbortSignal.timeout(Math.min(timeoutMs, 10000))
      });
      if (res.status === 429) {
        this.lastWakeResult = {
          ok: false,
          action: 'cooldown_blocked',
          machineState: 'suspended',
          cooldownUntil: null,
          durationMs: Date.now() - start,
          detail: 'Standby returned HTTP 429 cooldown'
        };
        return this.lastWakeResult;
      }
      if (!res.ok) {
        throw new Error(`STANDBY_HTTP_${res.status}`);
      }
      this.lastWakeResult = {
        ok: true,
        action: 'direct_http',
        machineState: 'running',
        cooldownUntil: null,
        durationMs: Date.now() - start,
        detail: 'Standby reachable via HTTP'
      };
      return this.lastWakeResult;
    } catch (err: any) {
      this.lastWakeResult = {
        ok: false,
        action: 'failed',
        machineState: null,
        cooldownUntil: null,
        durationMs: Date.now() - start,
        detail: err?.message ? String(err.message) : 'Standby HTTP probe failed'
      };
      return this.lastWakeResult;
    }
  }

  public getStandbyHealth(): StandbyHealth {
    const role = process.env.NODE_ROLE || 'primary';
    return {
      role,
      standbyState: role === 'standby' ? this.standbyState : 'primary_active',
      autoSuspendEnabled: this.autoSuspendEnabled,
      idleTimeoutSeconds: Math.round(this.idleTimeoutMs / 1000),
      batchSize: this.batchSize,
      maxRetries: this.maxRetries,
      retryBaseMs: this.retryBaseMs,
      activeReplicationTransactions: this.activeReplicationTransactions,
      unappliedBatchCount: this.unappliedBatchCount,
      snapshotRestoreActive: this.snapshotRestoreActive,
      recoveryTaskRunning: this.recoveryTaskRunning,
      ownershipTransitionInProgress: this.ownershipTransitionInProgress,
      lastActivityAt: new Date(this.lastActivityAt).toISOString(),
      lastAckSentAt: this.lastAckSentAt,
      lastWakeResult: this.lastWakeResult,
      lastSuspensionResult: this.lastSuspensionResult,
      idleReadiness: this.evaluateIdleReadiness()
    };
  }
}

export const standbyLifecycle = new StandbyLifecycleManager();
