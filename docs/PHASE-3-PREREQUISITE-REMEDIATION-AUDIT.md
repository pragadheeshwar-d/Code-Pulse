# Phase 3 Prerequisite Remediation Audit

Audit date: 2026-12-12

## Result

**PREREQUISITES: INCOMPLETE**

This remediation adds database-neutral D1 replication and durable ownership
primitives, but it does not claim complete Worker migration or Phase 3 write
admission. Existing backend Phase 2 status remains incomplete because the full
Worker/D1 mutation denominator has not yet been migrated and validated.

## Implemented primitives

| Component | Location | Guarantee |
|---|---|---|
| SQLite outbox foundation | `backend/src/db/replication.ts` | Existing `BEGIN IMMEDIATE` application-plus-outbox atomicity |
| D1 outbox adapter | `worker/db/replication.ts` | D1 `batch()` atomic application statements plus outbox insert |
| D1 outbox schema | `worker/db/schema.ts` | Durable auto-increment event sequence, unique transaction IDs, checksums, status |
| D1 ownership authority | `worker/db/ownership.ts` | Durable conditional lease acquisition, epochs, token hashes, expiration checks |
| Local ownership authority | `services/failover-controller/src/durable-ownership.ts` | Durable SQLite lease state, monotonic epochs, hashed fencing tokens, fail-closed checks |
| Worker trusted context provider | `worker/db/ownership-context.ts` | Authority-backed, request-local context with expiry/epoch/token-hash validation |

The D1 adapter rejects missing node identity, target identity, fencing token, or
non-positive leadership epochs. It does not use process-local sequence counters.
The local authority never persists plaintext fencing tokens.

## Mutation inventory and current status

| Runtime | Areas | Current status | Blocker |
|---|---|---|---|
| Express/SQLite | Existing Phase 2 migrated routes/services | Partially migrated | Phase 2 audit still marks Worker/D1 paths unresolved |
| Worker/D1 | Auth and email flows | Requires migration | Direct `prepare().run()` and `batch()` paths remain |
| Worker/D1 | Profile/settings and platform routes | Requires migration | Direct writes remain in `worker/routes/api.ts` and `worker/routes/domain.ts` |
| Worker/D1 | Sync and catalog jobs | Requires migration | Multi-batch workflows need logical event boundaries |
| Worker/D1 | Goals and leaderboard | Requires migration | Direct goal status and score/snapshot writes remain |
| Worker/D1 | Practice progress | Requires migration | Direct progress/catalog writes remain |
| Worker/D1 | Institutional services | Requires migration | Enrollment, professor, admin, assignment, and transfer writes remain |
| Worker/D1 | Scheduled maintenance | Requires migration | Scheduled writes in `worker/index.ts` remain direct |

## Ownership limitations

The existing `OwnershipManager` remains an in-memory simulator and is not an
authority. The new local SQLite and D1 authority adapters provide durable
primitives, but they are not yet wired into every application write boundary.
No production-safe cross-machine authority is configured or tested. Therefore
automatic promotion and centralized write admission remain disabled.

## Required next work

1. Integrate the trusted provider with an internal controller/job boundary
   without accepting client-supplied fencing metadata.
2. Migrate every Worker mutation to `withD1ReplicatedBatch` and record the
   function-level matrix.
3. Add Worker-compatible tests for D1 batch atomicity, sequence ordering,
   duplicate events, authority outage, and stale-owner rejection.
4. Wire SQLite backend mutations through an authority-aware transaction wrapper.
5. Only then begin Phase 3 centralized write admission.

## Validation limitations

- `npm run typecheck:worker` now provides a dedicated strict Worker typecheck and
  passes.
- `npm run test:d1:local` now executes an isolated Wrangler local D1 smoke test
  for replication and ownership schema.
- The full Worker request integration runner is still unavailable.
- `services/failover-controller` lacks installed local `tsc` and `vitest`
  executables, so its build/tests could not run.
- No deployment, production database, credential, port, or InstaBox operation
  was performed.
