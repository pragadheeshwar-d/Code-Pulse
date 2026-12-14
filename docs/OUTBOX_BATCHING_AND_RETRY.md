# CodePulse — Outbox Batching and Durable Retry

## Batching
- `withReplicatedTransaction` emits an in-process `onOutboxCommit` notification after SQLite `COMMIT`.
- `ReplicationSyncManager.scheduleSyncAttempt(50)` coalesces concurrent commits within `REPLICATION_BATCH_DEBOUNCE_MS` (default `50ms`) into a single wake-up and `POST /internal/replication/events/batch` call (up to `STANDBY_SYNC_BATCH_SIZE`, default `100` events).
- Server B replies with a signed HMAC acknowledgement (`ackSignature`); Server A marks events `acknowledged` atomically via `markOutboxBatchAcknowledged()` only after signature verification.

## Durable Retry State (`replication_retry_state`)
Persisted in SQLite across Server A restarts:
- `retry_count`
- `next_retry_at`
- `last_error`
- `last_attempt_at`
- `last_wake_result`
- `last_wake_at`

Failures use bounded exponential backoff with 25% jitter (`Math.min(baseMs * 2^retry_count + jitter, 60000)`), up to `STANDBY_SYNC_MAX_RETRIES`. Pending outbox events are never discarded on wake or network failures.
