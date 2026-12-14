# Complete Database Write Inventory

Audit basis: all `backend/src/**/*.ts` prepared-statement `.run()`, database
`.exec()`, and replication-helper call sites inspected on 2026-12-12.

| Area | Files/functions | Mutation scope | Fenced/outbox status | Status |
|---|---|---|---|---|
| Schema/bootstrap | `db/schema.ts:initializeDatabase` | DDL/default seed | Infrastructure only | EXEMPT |
| Ownership | `db/ownership.ts:acquireOwnershipLease` | epoch/token lease | Same-DB transaction | PROTECTED |
| Replication | `db/replication.ts:withReplicatedTransaction` | outbox/sequence | Fenced + atomic | PROTECTED |
| Receiver | `db/replication-receiver.ts:receive` | applied/checkpoint | Receiver transaction | PROTECTED |
| Auth registration | `routes/auth.routes.ts:register` | users/auth/settings | Direct writes remain | BLOCKED |
| Auth/session | `routes/auth.routes.ts`, `auth/auth.ts` | sessions/accounts/tokens | Partial helper use | BLOCKED |
| Profile/settings | `routes/api.routes.ts`, `routes/settings.routes.ts` | profile/settings/privacy | Mixed direct/helper | BLOCKED |
| Education/social | `routes/settings.routes.ts` | CRUD | Partial helper use | BLOCKED |
| Email/security | `routes/settings.routes.ts` | email/password/session | Direct multi-write paths | BLOCKED |
| Platform connect | `routes/domain.routes.ts`, `services/platform.service.ts` | accounts/challenges | Mixed direct/helper | BLOCKED |
| Verification | `verification/verification.service.ts` | challenges/accounts | Mixed direct/helper | BLOCKED |
| Goals | `services/goal.service.ts`, `routes/api.routes.ts` | goals/progress | Partial helper use | BLOCKED |
| Sync | `services/sync.service.ts`, `jobs/sync.job.ts` | stats/problems/activity/contests | Direct bulk writes remain | BLOCKED |
| Leaderboards | `services/leaderboard.service.ts` | preferences/follows/scores | Direct writes remain | BLOCKED |
| Maintenance | `db/maintenance.ts` | cleanup/pruning | Direct writes remain | BLOCKED |
| Scheduled/catalog | `jobs/sync.job.ts`, catalog paths | logs/catalog/checkpoints | Direct writes remain | BLOCKED |
| Administrative | institutional/admin/professor routes/services | enrollment/assignments | Direct writes remain | BLOCKED |

This is a complete area/function-family inventory, but not a closed function
denominator for migration coverage. The listed BLOCKED families require
function-level decomposition before deployment review.
