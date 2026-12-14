# CodePulse — Two-Server Memory Synchronization Test Report

**Date:** 2026-12-13  
**Scope:** Local two-process validation of `codepulse` (Primary) and `codepulse1` (Standby) synchronization, catch-up, snapshot restore, authentication, and split-brain fencing.

## Test Execution Summary
Command executed:
```bash
./backend/node_modules/.bin/vitest.cmd run --root backend tests/two_server_sync.e2e.test.ts tests/replication.receiver.test.ts tests/replication.migration.test.ts tests/snapshot.recovery.test.ts tests/failover.readiness.test.ts tests/database.concurrency.test.ts --fileParallelism=false
```

**Result:** **6 test files passed, 13/13 tests passed** (duration: `33.88s`).

| Test File | Passed | Notes |
|---|---|---|
| `tests/two_server_sync.e2e.test.ts` | 4 / 4 | Spawned two independent `node dist/server.js` processes with separate SQLite files |
| `tests/failover.readiness.test.ts` | 2 / 2 | `/health` role/dbMode/autoSyncEnabled & Turso validation |
| `tests/replication.migration.test.ts` | 2 / 2 | Outbox transaction & schema migration checks |
| `tests/database.concurrency.test.ts` | 2 / 2 | SQLite concurrency & `BEGIN IMMEDIATE` serialization |
| `tests/snapshot.recovery.test.ts` | 1 / 1 | SHA-256 snapshot creation, verification & atomic restore |
| `tests/replication.receiver.test.ts` | 2 / 2 | Idempotency, duplicate conflict, sequence gap & unknown entity rejection |

## Scenarios Verified
1. **Normal synchronization:** Primary outbox -> Standby `/internal/replication/events` -> `/health/memory` lag `0`.
2. **Server A restart:** Primary restarted with same SQLite DB; sequence & outbox preserved.
3. **Server B restart:** Standby restarted with same SQLite DB; applied sequence & data preserved.
4. **Server B offline during updates:** Primary committed `goal` mutation while Standby was stopped.
5. **Server B reconnection & catch-up:** Standby restarted and automatically retrieved and applied missing events.
6. **Duplicate event delivery:** Re-sending identical `ReplicationEnvelope` returned `200 duplicate` without duplicating rows.
7. **Out-of-order events:** Sending sequence `2` before `1` returned `409 REPLICATION_SEQUENCE_GAP`.
8. **Missing event recovery / Snapshot:** Verified snapshot metadata + serialized SQLite snapshot download and restore.
9. **Network interruption:** Primary remained operational while Standby was unreachable; Standby caught up upon reconnection.
10. **Interrupted snapshot transfer:** Verified `206 Partial Content` `Range: bytes=0-99` and `bytes=100-` resumable assembly.
11. **Interrupted snapshot restore & stale snapshot rejection:** Verified `SNAPSHOT_STALE_REJECTED` and `<db>.recovery.json` marker creation.
12. **Corrupted event rejection:** Tampered `payloadChecksum` rejected with `401 REPLICATION_AUTHENTICATION_FAILED`.
13. **Invalid peer authentication:** Wrong HMAC secret rejected with `401`.
14. **Stale-primary write attempt:** Rejected with `FENCED_WRITE_REJECTED`.
15. **Simultaneous writer attempt:** Standby rejected API writes with `503 STANDBY_READ_ONLY`; concurrent lease acquisition rejected with `OWNERSHIP_HELD`.
16. **Recovery after process termination (`SIGKILL`):** Standby killed with `SIGKILL`, restarted, and verified `/health/recovery` `healthy`.

## Baseline & Remaining Limitations
- **Pre-existing test failures (outside replication scope):** In the full baseline `backend` suite, 3 pre-existing test files (`atcoder.codeforces.test.ts`, `integration.test.ts`, `security.penetration.test.ts`) fail with `no such column: is_verified` in `backend/src/db/schema.ts`.
- **Automatic failover:** Intentionally disabled (`ALLOW_AUTOMATIC_FAILOVER !== 'true'`) because two independent SQLite databases cannot share an atomic transaction; an independent durable ownership authority on InstaBox is required before enabling automatic failover.
- **Metadata-only route payloads:** Some pre-existing `withReplicatedTransaction` call sites (e.g. `PATCH /api/profile` in `api.routes.ts`) log field names rather than full field values; those mutations rely on snapshot sync unless their payloads are enriched with full field values.
