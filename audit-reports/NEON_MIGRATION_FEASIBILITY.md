# Neon PostgreSQL Migration Feasibility — CodePulse

> **Overall Verdict**: **FEASIBLE (`PASS` for schema & adapter; `PARTIAL` for full route/service cutover)**

## 1. Existing Neon / PostgreSQL Readiness
- **Connection Pooling (`backend/src/db/adapter/postgres.adapter.ts`)**: `PASS` — Uses `pg.Pool` with configurable `PG_POOL_MAX` (default 10), `idleTimeoutMillis` (30s), `connectionTimeoutMillis` (5s), `statement_timeout` (10s), and optional SSL (`PG_SSL=true`).
- **Migrations (`backend/src/db/postgres-schema.ts`)**: `PASS` — 8 idempotent migrations (`001_initial_core_schema` through `008_settings_full_columns`) protected by `pg_advisory_lock(84729103)`.
- **Better Auth (`backend/src/auth/auth.ts:12-21`)**: `PASS` — Resolves to `postgresAdapter.getPool()` when `DATABASE_URL` is set.
- **Fencing & Leases (`backend/src/db/postgres-fencing.ts`)**: `PASS` — Implements `ownership_state` (`FOR UPDATE`), `acquirePostgresOwnership`, `transferPostgresOwnership`, `renewPostgresOwnership`, and `withPostgresFencedTransaction`.
- **Background Sync Jobs (`backend/src/services/syncJob.service.ts`)**: `PASS` — Supports PostgreSQL `sync_jobs` and `sync_job_platforms` with 202 Accepted + polling.

## 2. Remaining Gaps
1. **Dual-Mode SQLite Fallbacks**: `getDb()` is still present in `settings.routes.ts`, `api.routes.ts`, `domain.routes.ts`, `leaderboard.service.ts`, etc.
2. **Transaction-Boundary Fencing**: `withPostgresFencedTransaction` is not yet enforced on every application mutation route.
3. **Pooled vs Direct Connections**: For Neon, runtime traffic should use Neon's `-pooler` endpoint (`?sslmode=require`), while advisory-locked migrations (`runMigrations()`) should use the direct (non-pooled) connection string if PgBouncer transaction pooling is enabled.
