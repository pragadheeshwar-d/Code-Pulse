import { describe, it, expect } from 'vitest';
import {
  createInitialFailoverRecord,
  evaluateFailoverState,
  FailoverThresholds,
  NodeProbeResult
} from '../src/stateMachine';

const thresholds: FailoverThresholds = {
  failureThreshold: 3,
  recoveryThreshold: 3,
  expectedVersion: '1.2.0'
};

const healthyPrimary: NodeProbeResult = { ok: true, outcome: 'healthy', httpStatus: 200, version: '1.2.0' };
const healthyBackup: NodeProbeResult = { ok: true, outcome: 'healthy', httpStatus: 200, version: '1.2.0' };

describe('CodePulse Failover State Machine', () => {
  it('stays PRIMARY_ACTIVE when primary is healthy', () => {
    const s0 = createInitialFailoverRecord();
    const s1 = evaluateFailoverState(s0, healthyPrimary, null, thresholds);
    expect(s1.state).toBe('PRIMARY_ACTIVE');
    expect(s1.activeOrigin).toBe('primary');
    expect(s1.consecutivePrimaryFailures).toBe(0);
  });

  it('enters PRIMARY_SLEEPING on first wake timeout without failing over', () => {
    const s0 = createInitialFailoverRecord();
    const s1 = evaluateFailoverState(
      s0,
      { ok: false, outcome: 'sleeping_wake_timeout', detail: 'AbortError' },
      healthyBackup,
      thresholds
    );
    expect(s1.state).toBe('PRIMARY_SLEEPING');
    expect(s1.activeOrigin).toBe('primary');

    // Recovers on next probe
    const s2 = evaluateFailoverState(s1, healthyPrimary, null, thresholds);
    expect(s2.state).toBe('PRIMARY_ACTIVE');
    expect(s2.activeOrigin).toBe('primary');
  });

  it('immediately fails over to BACKUP_ACTIVE on platform cooldown when backup version matches', () => {
    const s0 = createInitialFailoverRecord();
    const s1 = evaluateFailoverState(
      s0,
      { ok: false, outcome: 'cooldown', httpStatus: 429, cooldownUntil: '2026-12-08T05:32:07Z' },
      healthyBackup,
      thresholds
    );
    expect(s1.state).toBe('BACKUP_ACTIVE');
    expect(s1.activeOrigin).toBe('backup');
    expect(s1.cooldownUntil).toBe('2026-12-08T05:32:07Z');
  });

  it('fails over after reaching failureThreshold for sustained app errors', () => {
    let state = createInitialFailoverRecord();
    const appErr: NodeProbeResult = { ok: false, outcome: 'app_error', httpStatus: 502, detail: 'HTTP 502' };

    state = evaluateFailoverState(state, appErr, healthyBackup, thresholds);
    expect(state.state).toBe('PRIMARY_SLEEPING');
    expect(state.activeOrigin).toBe('primary');

    state = evaluateFailoverState(state, appErr, healthyBackup, thresholds);
    expect(state.state).toBe('PRIMARY_SLEEPING');
    expect(state.activeOrigin).toBe('primary');

    state = evaluateFailoverState(state, appErr, healthyBackup, thresholds);
    expect(state.state).toBe('BACKUP_ACTIVE');
    expect(state.activeOrigin).toBe('backup');
  });

  it('transitions to BOTH_UNAVAILABLE if backup has version mismatch or is down', () => {
    const s0 = createInitialFailoverRecord();
    const mismatch = evaluateFailoverState(
      s0,
      { ok: false, outcome: 'cooldown', httpStatus: 429 },
      { ok: true, outcome: 'healthy', httpStatus: 200, version: '1.1.0' },
      thresholds
    );
    expect(mismatch.state).toBe('BOTH_UNAVAILABLE');
    expect(mismatch.activeOrigin).toBe('none');

    const down = evaluateFailoverState(
      s0,
      { ok: false, outcome: 'cooldown', httpStatus: 429 },
      { ok: false, outcome: 'network_error', detail: 'ECONNREFUSED' },
      thresholds
    );
    expect(down.state).toBe('BOTH_UNAVAILABLE');
    expect(down.activeOrigin).toBe('none');
  });

  it('requires recoveryThreshold consecutive healthy probes before FAILBACK_PENDING -> PRIMARY_ACTIVE', () => {
    let state = evaluateFailoverState(
      createInitialFailoverRecord(),
      { ok: false, outcome: 'cooldown', httpStatus: 429 },
      healthyBackup,
      thresholds
    );
    expect(state.state).toBe('BACKUP_ACTIVE');

    state = evaluateFailoverState(state, healthyPrimary, healthyBackup, thresholds);
    expect(state.state).toBe('PRIMARY_RECOVERING');
    expect(state.activeOrigin).toBe('backup');

    state = evaluateFailoverState(state, healthyPrimary, healthyBackup, thresholds);
    expect(state.state).toBe('PRIMARY_RECOVERING');
    expect(state.activeOrigin).toBe('backup');

    state = evaluateFailoverState(state, healthyPrimary, healthyBackup, thresholds);
    expect(state.state).toBe('FAILBACK_PENDING');

    state = evaluateFailoverState(state, healthyPrimary, healthyBackup, thresholds);
    expect(state.state).toBe('PRIMARY_ACTIVE');
    expect(state.activeOrigin).toBe('primary');
  });
});
