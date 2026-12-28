# 08 — Two-Process Concurrency Verification

- **Test**: `backend/tests/phase4_sync_engine.test.ts` (Test 5)
- **Setup**: Launched a genuine second Node.js OS child process (`node --import tsx proc_b.mjs` with `NODE_ID=codepulse1`) connected to the same isolated `embedded-postgres` v19.0 instance as Process A.
- **Verified Behaviors**:
  1. Process B observed `SYNC_ALREADY_RUNNING` and the same `activeJobId` via `getSyncEligibility()`.
  2. Process B's `enqueueSyncJob()` returned `alreadyActive: true` with the same `jobId` (no duplicate job created).
  3. Process B claimed the queued job (`claimGeneration: 1`).
  4. Process A's stale-claim `syncPlatform()` call (`claimGeneration: 0`, stale `claimToken`) was rejected with `STALE_WORKER_FENCED`, leaving `stat_snapshots` count at `0`.
