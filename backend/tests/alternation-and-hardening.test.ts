import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isPrimaryWriteEnabled,
  setPrimaryWriteEnabled,
  startOwnershipRenewalWorker
} from '../src/db/postgres-fencing.js';
import { AlternationController } from '../src/replication/alternation-controller.js';

describe('Ownership Renewal Worker & Alternation Controller', () => {
  beforeEach(() => {
    setPrimaryWriteEnabled(true);
  });

  it('disables primary writes when renewal fails', async () => {
    const mockPool: any = {
      connect: vi.fn().mockRejectedValue(new Error('PG_DISCONNECTED'))
    };
    let failedErr: Error | null = null;
    const worker = startOwnershipRenewalWorker({
      pool: mockPool,
      nodeId: 'codepulse',
      epoch: 2,
      fencingToken: 'tok-1',
      intervalMs: 20,
      jitterMs: 0,
      onFailure: (err) => {
        failedErr = err;
      }
    });

    await new Promise((r) => setTimeout(r, 60));
    worker.stop();

    expect(failedErr).not.toBeNull();
    expect(isPrimaryWriteEnabled()).toBe(false);
  });

  it('blocks alternation when ALLOW_AUTOMATIC_FAILOVER is false', async () => {
    const ctrl = new AlternationController({ allowAutomaticFailover: false });
    const res = await ctrl.executePlannedTransfer({
      isPostgresReachable: async () => true,
      isStandbyHealthy: async () => true,
      transferOwnership: async () => ({ ok: true, newEpoch: 2 })
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('AUTOMATIC_FAILOVER_DISABLED');
    expect(res.activePrimary).toBe('codepulse');
  });

  it('transitions to OWNERSHIP_UNCERTAIN if PostgreSQL is unreachable', async () => {
    const ctrl = new AlternationController({ allowAutomaticFailover: true });
    const res = await ctrl.executePlannedTransfer({
      isPostgresReachable: async () => false,
      isStandbyHealthy: async () => true,
      transferOwnership: async () => ({ ok: true, newEpoch: 2 })
    });
    expect(res.ok).toBe(false);
    expect(res.state).toBe('OWNERSHIP_UNCERTAIN');
    expect(res.activePrimary).toBe('codepulse');
  });

  it('aborts transfer if standby is unhealthy', async () => {
    const ctrl = new AlternationController({ allowAutomaticFailover: true });
    const res = await ctrl.executePlannedTransfer({
      isPostgresReachable: async () => true,
      isStandbyHealthy: async () => false,
      transferOwnership: async () => ({ ok: true, newEpoch: 2 })
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('STANDBY_UNHEALTHY');
    expect(res.state).toBe('PRIMARY_ACTIVE');
    expect(res.activePrimary).toBe('codepulse');
  });

  it('executes planned A -> B and B -> A transfers and respects 8h schedule & pause/resume', async () => {
    const t0 = 1_000_000;
    const ctrl = new AlternationController({
      activePrimary: 'codepulse',
      epoch: 2,
      primaryStartedAt: t0,
      maxRuntimeMs: 8 * 3600 * 1000,
      safetyBufferMs: 15 * 60 * 1000,
      allowAutomaticFailover: true
    });

    expect(ctrl.shouldRotate(t0 + 7 * 3600 * 1000)).toBe(false);
    expect(ctrl.shouldRotate(t0 + 7 * 3600 * 1000 + 45 * 60 * 1000)).toBe(true);

    ctrl.pause();
    expect(ctrl.shouldRotate(t0 + 8 * 3600 * 1000)).toBe(false);
    ctrl.resume();

    const resAB = await ctrl.executePlannedTransfer(
      {
        isPostgresReachable: async () => true,
        isStandbyHealthy: async () => true,
        transferOwnership: async (_from, _to, epoch) => ({ ok: true, newEpoch: epoch + 1 })
      },
      t0 + 8 * 3600 * 1000
    );
    expect(resAB.ok).toBe(true);
    expect(resAB.activePrimary).toBe('codepulse1');
    expect(resAB.epoch).toBe(3);

    const resBA = await ctrl.executePlannedTransfer(
      {
        isPostgresReachable: async () => true,
        isStandbyHealthy: async () => true,
        transferOwnership: async (_from, _to, epoch) => ({ ok: true, newEpoch: epoch + 1 })
      },
      t0 + 16 * 3600 * 1000
    );
    expect(resBA.ok).toBe(true);
    expect(resBA.activePrimary).toBe('codepulse');
    expect(resBA.epoch).toBe(4);
  });
});
