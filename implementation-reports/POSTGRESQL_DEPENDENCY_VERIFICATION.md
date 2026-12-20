# PostgreSQL Dependency Verification — CodePulse

## Verification of Remaining `getDb()` Calls
Every application route, service, and job in `backend/src/` checks `isPostgresEnabled()` (or `DATABASE_URL` / `DB_DIALECT === 'postgres'`) and routes to `postgresAdapter` + `withAuthoritativeTransaction`:
- **Routes**: `api.routes.ts`, `auth.routes.ts`, `domain.routes.ts`, `settings.routes.ts` (`PASS` — dual-mode, PostgreSQL primary).
- **Services**: `analytics.service.ts`, `goal.service.ts`, `leaderboard.service.ts`, `platform.service.ts`, `sync.service.ts`, `syncJob.service.ts`, `verification.service.ts` (`PASS`).
- **Jobs & Maintenance**: `sync.job.ts`, `maintenance.ts` (`PASS` — uses `pg_try_advisory_lock` in PostgreSQL mode).
- **Production Guard**: `database.ts:getDb()` fails closed with `SQLITE_DISABLED_IN_PRODUCTION` in `NODE_ENV=production`.
- **Legacy Replication Modules**: `ownership.ts`, `sync-manager.ts`, `transport.ts`, `standby-lifecycle.ts` remain for SQLite test fixtures / legacy peer replication and are inactive when `REPLICATION_PEER_URL` is unset.
