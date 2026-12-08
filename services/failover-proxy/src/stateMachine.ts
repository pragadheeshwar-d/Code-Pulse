export type FailoverState =
  | 'PRIMARY_ACTIVE'
  | 'PRIMARY_SLEEPING'
  | 'PRIMARY_UNAVAILABLE'
  | 'BACKUP_CHECKING'
  | 'BACKUP_ACTIVE'
  | 'PRIMARY_RECOVERING'
  | 'FAILBACK_PENDING'
  | 'BOTH_UNAVAILABLE';

export type ActiveOrigin = 'primary' | 'backup' | 'none';

export type ProbeOutcome =
  | 'healthy'
  | 'sleeping_wake_timeout'
  | 'cooldown'
  | 'app_error'
  | 'network_error';

export interface NodeProbeResult {
  ok: boolean;
  outcome: ProbeOutcome;
  httpStatus?: number | null;
  version?: string | null;
  cooldownUntil?: string | null;
  detail?: string;
}

export interface FailoverRecord {
  state: FailoverState;
  activeOrigin: ActiveOrigin;
  consecutivePrimaryFailures: number;
  consecutivePrimaryRecoveries: number;
  knownPrimaryVersion: string | null;
  lastBackupVersion: string | null;
  lastTransitionAt: string;
  lastProbeAt: string;
  lastReason: string;
  cooldownUntil: string | null;
}

export interface FailoverThresholds {
  failureThreshold: number;
  recoveryThreshold: number;
  expectedVersion?: string | null;
}

export function createInitialFailoverRecord(nowIso = new Date().toISOString()): FailoverRecord {
  return {
    state: 'PRIMARY_ACTIVE',
    activeOrigin: 'primary',
    consecutivePrimaryFailures: 0,
    consecutivePrimaryRecoveries: 0,
    knownPrimaryVersion: null,
    lastBackupVersion: null,
    lastTransitionAt: nowIso,
    lastProbeAt: nowIso,
    lastReason: 'Initial state',
    cooldownUntil: null
  };
}

function isVersionCompatible(
  backupVersion: string | null | undefined,
  expectedVersion: string | null | undefined,
  knownPrimaryVersion: string | null | undefined
): boolean {
  const target = expectedVersion || knownPrimaryVersion;
  if (!target || !backupVersion) return true;
  return backupVersion.trim() === target.trim();
}

/**
 * Deterministic 8-state transition function for CodePulse automatic failover.
 * Distinguishes idle sleep (single wake timeout) from platform cooldowns and
 * sustained application/network outages, and verifies backup version parity.
 */
export function evaluateFailoverState(
  prev: FailoverRecord,
  primary: NodeProbeResult,
  backup: NodeProbeResult | null,
  thresholds: FailoverThresholds,
  nowIso = new Date().toISOString()
): FailoverRecord {
  const next: FailoverRecord = {
    ...prev,
    lastProbeAt: nowIso,
    knownPrimaryVersion: primary.version || prev.knownPrimaryVersion,
    lastBackupVersion: backup?.version || prev.lastBackupVersion
  };

  const setTransition = (
    state: FailoverState,
    activeOrigin: ActiveOrigin,
    reason: string
  ): FailoverRecord => {
    if (state !== prev.state) {
      next.lastTransitionAt = nowIso;
    }
    next.state = state;
    next.activeOrigin = activeOrigin;
    next.lastReason = reason;
    return next;
  };

  // Helper to evaluate backup readiness when primary cannot serve traffic
  const routeViaBackupCheck = (reasonPrefix: string): FailoverRecord => {
    if (!backup || !backup.ok) {
      return setTransition(
        'BOTH_UNAVAILABLE',
        'none',
        `${reasonPrefix}; backup unavailable (${backup?.detail || backup?.outcome || 'not configured'})`
      );
    }

    if (!isVersionCompatible(backup.version, thresholds.expectedVersion, next.knownPrimaryVersion)) {
      return setTransition(
        'BOTH_UNAVAILABLE',
        'none',
        `${reasonPrefix}; backup version mismatch (got ${backup.version}, expected ${thresholds.expectedVersion || next.knownPrimaryVersion})`
      );
    }

    return setTransition('BACKUP_ACTIVE', 'backup', `${reasonPrefix}; backup healthy (v${backup.version || 'unknown'})`);
  };

  // Case 1: Primary probe succeeded
  if (primary.ok) {
    next.consecutivePrimaryFailures = 0;
    next.cooldownUntil = null;

    if (prev.state === 'PRIMARY_ACTIVE' || prev.state === 'PRIMARY_SLEEPING') {
      next.consecutivePrimaryRecoveries = 0;
      return setTransition('PRIMARY_ACTIVE', 'primary', 'Primary healthy');
    }

    if (prev.state === 'BACKUP_ACTIVE' || prev.state === 'BOTH_UNAVAILABLE' || prev.state === 'PRIMARY_UNAVAILABLE' || prev.state === 'BACKUP_CHECKING') {
      next.consecutivePrimaryRecoveries = 1;
      if (thresholds.recoveryThreshold <= 1) {
        return setTransition('PRIMARY_ACTIVE', 'primary', 'Primary recovered and passed health verification');
      }
      const activeOrigin: ActiveOrigin = backup?.ok ? 'backup' : 'none';
      return setTransition(
        'PRIMARY_RECOVERING',
        activeOrigin,
        `Primary recovery probe 1/${thresholds.recoveryThreshold} succeeded`
      );
    }

    if (prev.state === 'PRIMARY_RECOVERING') {
      next.consecutivePrimaryRecoveries = prev.consecutivePrimaryRecoveries + 1;
      if (next.consecutivePrimaryRecoveries >= thresholds.recoveryThreshold) {
        return setTransition(
          'FAILBACK_PENDING',
          prev.activeOrigin,
          `Primary passed ${next.consecutivePrimaryRecoveries} consecutive health checks; ready for failback`
        );
      }
      return setTransition(
        'PRIMARY_RECOVERING',
        prev.activeOrigin,
        `Primary recovery probe ${next.consecutivePrimaryRecoveries}/${thresholds.recoveryThreshold} succeeded`
      );
    }

    if (prev.state === 'FAILBACK_PENDING') {
      next.consecutivePrimaryRecoveries = 0;
      return setTransition('PRIMARY_ACTIVE', 'primary', 'Failback completed to primary');
    }
  }

  // Case 2: Primary probe failed
  next.consecutivePrimaryRecoveries = 0;

  // 2a. Platform cooldown detected -> immediate failover check (no point retrying sleeping wake)
  if (primary.outcome === 'cooldown') {
    next.consecutivePrimaryFailures = prev.consecutivePrimaryFailures + 1;
    next.cooldownUntil = primary.cooldownUntil || prev.cooldownUntil;
    return routeViaBackupCheck(
      `Primary in platform cooldown${next.cooldownUntil ? ` until ${next.cooldownUntil}` : ''}`
    );
  }

  // 2b. First idle-sleep wake timeout while currently on primary -> enter PRIMARY_SLEEPING without failing over yet
  if (
    primary.outcome === 'sleeping_wake_timeout' &&
    prev.state === 'PRIMARY_ACTIVE' &&
    prev.consecutivePrimaryFailures === 0
  ) {
    next.consecutivePrimaryFailures = 1;
    return setTransition('PRIMARY_SLEEPING', 'primary', 'Primary appears idle-sleeping; awaiting wake retry');
  }

  // 2c. Increment failures; if still below threshold and not already failed over, stay in PRIMARY_SLEEPING / PRIMARY_ACTIVE
  next.consecutivePrimaryFailures = prev.consecutivePrimaryFailures + 1;
  if (
    next.consecutivePrimaryFailures < thresholds.failureThreshold &&
    (prev.state === 'PRIMARY_ACTIVE' || prev.state === 'PRIMARY_SLEEPING')
  ) {
    return setTransition(
      'PRIMARY_SLEEPING',
      'primary',
      `Primary probe failed (${next.consecutivePrimaryFailures}/${thresholds.failureThreshold}): ${primary.detail || primary.outcome}`
    );
  }

  // 2d. Failure threshold reached (or primary failed again while on backup/recovering) -> check backup
  return routeViaBackupCheck(
    `Primary unavailable (${primary.detail || primary.outcome})`
  );
}
