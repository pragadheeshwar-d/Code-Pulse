# 11 — Synchronization Engine Audit

## 1. Synchronization Lifecycle (`backend/src/services/syncJob.service.ts`)

1. **Request & Deduplication**: `enqueueSyncJob(userId)` acquires `pg_advisory_xact_lock(hashtext(userId))`, ensures `users` row exists, checks for existing `queued`/`running` job (respecting `idx_sync_jobs_active_user` partial unique index), and returns `{ jobId, status, alreadyActive }` (`202 Accepted`).
2. **Concurrency Bounds**: `AsyncSemaphore` limits `MAX_CONCURRENT_JOBS=3`, `MAX_CONCURRENT_PLATFORMS=2`, `MAX_PENDING_JOBS=50` (configurable via env).
3. **Leases & Fencing**: `claimJob()` sets `claim_token`, increments `claim_generation`, and sets `lease_expires_at` (`SYNC_JOB_LEASE_SECONDS=120`). `updatePlatformStatus()` and `renewLease()` fence updates on `(id, status='running', claim_token, claim_generation)`.
4. **Recovery**: Startup `recoverExpiredJobs()` + periodic `startRecoveryLoop()` (`SYNC_JOB_RECOVERY_INTERVAL_SECONDS=60`, skipped when `isServerDraining()`).
5. **Default Mode**: `ENABLE_AUTO_SYNC=false` (manual-only by default to preserve Neon compute).

## 2. Confirmed Synchronization Defects

1. **P0 — Unhandled Rejection / Missing Shutdown Drain for Background `processSyncJob`**:
   - When `enqueueSyncJob()` triggers `processSyncJob()` asynchronously, `server.ts` shutdown (`stopRecoveryLoop()`, `server.close()`, `postgresAdapter.disconnect()`) does **not** await in-flight `processSyncJob` promises.
   - **Observed Failure**: `SyncJobService.updatePlatformStatus` (`syncJob.service.ts:359`) threw `Unhandled Rejection: Error: Cannot use a pool after calling end on the pool` during `tests/single_backend_architecture.test.ts`, causing `npm test` to exit with code `1`.
2. **P2 — Hardcoded Platform Subset in `SYNC_JOB_PLATFORMS`**:
   - `syncJob.service.ts:36` defines `SYNC_JOB_PLATFORMS = ['leetcode', 'geeksforgeeks', 'atcoder']`, omitting `codeforces` and `codechef` from the default `SYNC_JOB_PLATFORMS` list (verify against `sync.service.ts` platform list).
