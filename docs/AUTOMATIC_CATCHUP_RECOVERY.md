# CodePulse — Automatic Catch-Up and Recovery

## Reconnection Flow
When Server B (`codepulse1`) wakes or restarts:
1. `ReplicationSyncManager.reconcileWithPeer()` authenticates Server A via `GET /internal/replication/checkpoint` (HMAC-SHA256 + timestamp replay window).
2. Compares local `applied_sequence` against Server A's `effectiveSequence` and `minOutboxSequence`.
3. If `localApplied + 1 >= minOutboxSequence` (or `minOutboxSequence === 0`), fetches missing batches via `GET /internal/replication/events?afterSequence=...&limit=...` and replays them idempotently.
4. If outbox history is unavailable, falls back to `recoverViaSnapshot()` using `VACUUM INTO` consistent snapshots, SHA-256 + `PRAGMA integrity_check` verification, resumable `Range` transfer, and `.recovery.json` crash-safety markers.
5. Never overwrites a newer authoritative database (`SNAPSHOT_STALE_REJECTED`).
