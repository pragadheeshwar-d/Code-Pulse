# CodePulse — PostgreSQL Architecture

## Overview
- **Adapter:** `backend/src/db/adapter/postgres.adapter.ts` (`PostgresDatabaseAdapter` using `pg.Pool`, `PG_POOL_MAX`, `PG_STATEMENT_TIMEOUT_MS`, `pg_advisory_lock` migrations, `schema_migrations` tracking).
- **Schema:** `backend/src/db/postgres-schema.ts` (`001_initial_core_schema`, `002_ownership_and_outbox`).
- **Transaction-Level Ownership Fencing:** `backend/src/db/postgres-fencing.ts` (`acquirePostgresOwnership`, `transferPostgresOwnership`, `withPostgresFencedTransaction` using `SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE` inside the same `BEGIN ... COMMIT` transaction as the domain mutation and `replication_outbox` insert).
