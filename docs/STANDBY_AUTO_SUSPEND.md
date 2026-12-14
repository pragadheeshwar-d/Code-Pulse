# CodePulse — Standby Auto-Suspend Policy

## Configuration
```env
STANDBY_AUTO_SUSPEND=true
STANDBY_IDLE_TIMEOUT_SECONDS=120
STANDBY_SYNC_BATCH_SIZE=100
STANDBY_SYNC_MAX_RETRIES=5
STANDBY_SYNC_RETRY_BASE_MS=2000
```

## Pre-Suspension Safety Verification (`StandbyLifecycleManager.evaluateIdleReadiness`)
Before `GET /health/standby` transitions to `idle_ready_for_suspend`, Server B verifies all 8 conditions:
1. `activeReplicationTransactions === 0` (no active replication transaction).
2. `unappliedBatchCount === 0` (no unapplied events in current batch).
3. `applied_sequence` is durably committed in SQLite `replication_state`.
4. `lastAckSentAt !== null` when any events have been applied.
5. `snapshotRestoreActive === false`.
6. `recoveryTaskRunning === false`.
7. `ownershipTransitionInProgress === false`.
8. `!hasIncompleteRecoveryMarker(dbPath)` (no `<db>.recovery.json` marker).

## InstaBox Platform Integration
On InstaBox free tier, sandboxes automatically suspend after **30 minutes** of idle time (`--auto-suspend 30m` fixed on free plan). Because Server A performs zero idle polling when `pendingEventCount === 0`, Server B naturally enters InstaBox idle auto-suspension without fighting the platform.
