# 03 — Sync Shutdown Reliability (`F-002`)

- **Root Cause**: `SyncJobService.enqueueSyncJob()` fired `setImmediate(() => void this.processSyncJob(...))` without tracking the promise or draining before `postgresAdapter.disconnect()`, causing `Error: Cannot use a pool after calling end on the pool` in `SyncJobService.updatePlatformStatus()`.
- **Implemented Remediation**:
  - Added `SyncLifecycleState` (`'INITIALIZING' | 'RUNNING' | 'DRAINING' | 'STOPPED'`), `activeJobPromises`, `pendingTimers`, `isDraining()`, `resetLifecycle()`, and `drain(timeoutMs)` to `backend/src/services/syncJob.service.ts`.
  - Added `postgresAdapter.isConnected()` guard in `backend/src/db/adapter/postgres.adapter.ts` and checked it in `claimJob()` and `updatePlatformStatus()`.
  - Updated `backend/src/server.ts` `shutdown()` to call `syncJobService.drain(8000)` before `postgresAdapter.disconnect()`.
  - Updated `backend/tests/single_backend_architecture.test.ts` `afterAll()` to await `syncJobService.drain(5000)` before `postgresAdapter.disconnect()`.
