# Worker/D1 Write-Migration Audit

Audit date: 2026-12-12

This audit records the current Worker/D1 mutation state. A mutation is marked
`MIGRATED` only when the actual execution path uses the D1 outbox boundary and
has a focused test. The new adapter alone does not qualify a service as
migrated.

| Mutation path | File | Database operation | Outbox integration | Tests | Status |
|---|---|---|---|---|---|
| Worker registration/login/session | `worker/routes/auth.ts` | INSERT/UPDATE/DELETE/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Email verification/reset | `worker/routes/auth.ts` | INSERT/UPDATE/DELETE/batch | Direct D1 statements remain; sensitive payload rules need implementation | No D1 adapter tests | REQUIRES DESIGN |
| Profile and settings bootstrap/update | `worker/routes/api.ts`, `worker/routes/settings.ts` | INSERT/UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Education and social links | `worker/routes/settings.ts` | INSERT/UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Password and session operations | `worker/routes/settings.ts` | UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| GitHub/platform connect/disconnect | `worker/routes/domain.ts`, `worker/services/platform.ts` | INSERT/UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Verification challenge lifecycle | `worker/services/verification.ts` | INSERT/UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Platform synchronization | `worker/services/sync.ts` | bulk INSERT/UPDATE | Multiple independent D1 batches remain | No D1 adapter tests | REQUIRES DESIGN |
| Catalog synchronization | `worker/services/catalogSync.ts` | bulk INSERT/UPDATE | Direct batches and statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Goals and computed status | `worker/services/goal.ts` | INSERT/UPDATE/DELETE | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Leaderboard scores/snapshots | `worker/services/leaderboard.ts` | UPSERT/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Practice catalog/progress | `worker/services/practice.ts` | UPSERT/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Enrollment and invitations | `worker/services/enrollment.ts` | INSERT/UPDATE/DELETE/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Institutional administration | `worker/services/admin.ts`, `worker/services/institutionalOps.ts` | INSERT/UPDATE/DELETE/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Professor/batch/assignment operations | `worker/services/professor.ts` | INSERT/UPDATE/DELETE/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Scheduled sync/catalog/leaderboard writes | `worker/index.ts` | INSERT/UPDATE/batch | Direct D1 statements remain | No D1 adapter tests | REQUIRES DESIGN |
| Schema initialization and migrations | `worker/db/schema.ts` | DDL/seed | Bootstrap-only | Existing initialization paths | NOT APPLICABLE |
| Ownership initialization/acquisition | `worker/db/ownership.ts` | DDL/UPDATE/SELECT | Durable authority primitive exists | No Worker runtime tests | BLOCKED |
| Replication schema initialization | `worker/db/replication.ts` | DDL/INSERT | Durable outbox primitive exists | No Worker runtime tests | BLOCKED |

## Adapter audit

- `withD1ReplicatedBatch` uses one D1 `batch()` containing application
  statements followed by an outbox insert.
- Outbox sequences are database-assigned using `AUTOINCREMENT`; no process-local
  sequence exists.
- Transaction IDs are unique at the database constraint.
- Payload checksums are generated, but a receiving-side checksum verifier is
  not implemented in this batch.
- Event shape validation is currently limited to required identity fields.
- Ownership metadata is required syntactically, but the mutation batch is not
  yet atomically coupled to an authority validation statement.
- Therefore database-boundary fencing is **BLOCKED** for Phase 3.

## Trusted context audit

`worker/db/ownership-context.ts` now provides an internal D1-backed lease
provider and a hash-only context conversion for the replication adapter. No
public route or scheduled job obtains ownership from request metadata. Because
no trusted controller/job integration is currently wired, every application
mutation remains `REQUIRES DESIGN`/`BLOCKED`; the provider does not increase the
migrated count.

## Type and test status

- `npm run typecheck:worker` now provides a dedicated strict Worker typecheck and
  passes.
- `npm run test:d1:local` executes the isolated Wrangler local D1 smoke harness
  and verifies the replication/ownership tables.
- A full Worker request integration runner is not yet configured; the current
  `test:worker` command reports that limitation explicitly.
- No Worker mutation is marked migrated until these validation gaps are fixed.

## Completion status

**WORKER/D1 MIGRATION: INCOMPLETE**

The next safe step is to establish a reproducible Worker TypeScript/D1 test
harness, then migrate one logical service boundary at a time through the D1
adapter while preserving the statuses in this matrix.
