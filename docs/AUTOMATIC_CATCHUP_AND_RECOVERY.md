# CodePulse — Automatic Catch-Up and Recovery

## Reconnection & Catch-Up Flow
Implemented in `ReplicationSyncManager.reconcileWithPeer()` (`backend/src/replication/sync-manager.ts`):

1. **Peer Authentication:** Standby sends a signed `GET /internal/replication/checkpoint` request with `X-CodePulse-Replication-Timestamp`, `X-CodePulse-Replication-Auth`, and `X-CodePulse-Node-Id`.
2. **Checkpoint Exchange:** Standby compares its local `replication_state.applied_sequence` against Primary's `effectiveSequence` and `minOutboxSequence`.
3. **Incremental Replay:** If `localApplied + 1 >= peer.minOutboxSequence` (or `minOutboxSequence === 0`), Standby fetches missing events in batches via `GET /internal/replication/events?afterSequence=<cursor>&limit=100`.
4. **Idempotent Validation & Application:** Each event is verified (HMAC signature, SHA-256 `payloadChecksum`, `leadershipEpoch >= localEpoch`, `sequenceNumber === applied_sequence + 1`) and applied inside `BEGIN IMMEDIATE`.
5. **Snapshot Fallback:** If the required sequence range is no longer in the Primary's outbox, Standby automatically falls back to `recoverViaSnapshot()`, restores the verified snapshot, and then replays any events committed after `snapshot.appliedSequence`.
6. **Consistency Verification:** Standby compares `computeDatabaseStateChecksum(db)` against Primary's `stateChecksum` and updates `lastSuccessfulSyncAt` only after verification.

## Interrupted Recovery Safety
- Any interrupted snapshot restore leaves `<dbPath>.recovery.json` on disk.
- `GET /health/recovery` reports `503 incomplete_recovery` and `isPromotionEligible()` blocks promotion until recovery completes cleanly.
