# CodePulse — Database Write Migration Audit

## Current State
- **SQLite (`withReplicatedTransaction`):** Used across `backend/src/routes/` (`api.routes.ts`, `auth.routes.ts`, `domain.routes.ts`, `settings.routes.ts`), `backend/src/services/` (`goal.service.ts`, `leaderboard.service.ts`, `platform.service.ts`, `sync.service.ts`), `backend/src/verification/verification.service.ts`, and `backend/src/db/maintenance.ts` (35 `entityType` values, all covered by `handlers.ts`).
- **PostgreSQL (`withPostgresFencedTransaction`):** Implemented in `backend/src/db/postgres-fencing.ts` with `FOR UPDATE` row locking on `ownership_state`.
- **Remaining Migration Work:** Route and service callers still invoke synchronous SQLite `withReplicatedTransaction()` and `getDb().prepare(...)`; migrating them to async `withPostgresFencedTransaction()` requires a live PostgreSQL instance (`DATABASE_URL`) and async route/service refactoring.
