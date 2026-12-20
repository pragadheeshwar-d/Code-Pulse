# Server A/B Failover & Ownership Analysis — CodePulse

- **Server A**: `codepulse` | **Server B**: `codepulse1`
- **Database**: Shared Neon PostgreSQL (`ownership_state` table, `id = 1`).

## 1. Implemented Primitives
- `backend/src/db/postgres-fencing.ts`: `acquirePostgresOwnership`, `transferPostgresOwnership`, `renewPostgresOwnership`, `withPostgresFencedTransaction` (`SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE`).
- `backend/src/server.ts:40-54`: Starts `startOwnershipRenewalWorker` (60s TTL, 20s interval) when `NODE_ROLE=primary`, `DATABASE_URL`, and `REPLICATION_FENCING_TOKEN` are set.
- `backend/src/middleware/write-admission.middleware.ts`: Rejects writes with `503` when `NODE_ROLE === 'standby'` or `!isPrimaryWriteEnabled()`.

## 2. Failure Scenario Matrix
| Scenario | Current Behavior | Risk |
|---|---|---|
| **Server A crashes** | Lease expires after 60s; Server B can acquire ownership if promoted. | `PARTIAL` (no automatic external orchestrator) |
| **8h InstaBox runtime limit** | `AlternationController` (`alternation-controller.ts`) exists but is **not wired** into `server.ts`. | `FAIL` (manual rotation required) |
| **Stale primary returns** | Renewal fails (`FENCED_WRITE_REJECTED`); `isPrimaryWriteEnabled()` becomes `false`. | `PASS` (tested in `postgres.lease_renewal.test.ts`) |
| **Neon unavailable** | `writeAdmissionMiddleware` and `/health/ready` return `503`. | `PASS` |
| **Split-brain (both active)** | `PrimaryDiscoveryManager` (`primaryDiscovery.ts:114-118`) detects >1 ready primary and throws `OWNERSHIP_CONFLICT`. | `PARTIAL` (app mutations must also use `withPostgresFencedTransaction`) |
