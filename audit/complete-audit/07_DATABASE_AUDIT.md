# 07 — Database and Data Integrity Audit

## 1. PostgreSQL Schema & Migrations (`backend/src/db/postgres-schema.ts`)

- **Total Migrations**: **13** (`001_initial_core_schema` through `013_request_idempotency`).
- **Total Tables**: **56** tables in PostgreSQL schema.
- **Total Indexes**: **20** explicit indexes (including partial unique index `idx_sync_jobs_active_user` on `sync_jobs(user_id) WHERE status IN ('queued', 'running')`).
- **Migration Locking**: `postgresAdapter.runMigrations()` acquires `pg_advisory_lock(84729103)` and records applied versions in `schema_migrations`.

## 2. Isolated PostgreSQL Verification Results (`embedded-postgres` v19.0)

| Test | Result | Timing |
|---|---|---|
| Fresh cluster init & start | **PASS** | `5680.5 ms` |
| Initial `runMigrations()` | **PASS** (`13` migrations applied) | `1279.1 ms` |
| Re-run `runMigrations()` (idempotency) | **PASS** (`0` migrations applied) | `12.5 ms` |
| `verifyRequiredSchema()` | **PASS** (`ok: true`, `missingTables: []`) | — |
| Connection Pool Config | `max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`, `statement_timeout: 10000` | — |

## 3. Database & Schema Integrity Findings

1. **P1 — Significant Schema Drift Between PostgreSQL and SQLite Migrations**:
   - `database/migrations/*.sql` (13 files, 46 tables) has **8 tables that do not exist in PostgreSQL** (`professor_profiles`, `assignment_targets`, `assignment_progress`, `institution_invites`, `institution_join_requests`, `student_import_jobs`, `student_transfer_history`, `join_code_rate_limits`), while PostgreSQL has **18 tables not in SQLite migrations** (`join_requests`, `student_invites`, `csv_import_jobs`, `request_idempotency`, `leaderboard_*`, `ownership_state`, `replication_*`, etc.).
2. **P1 — Dual User Identity Tables (`users` vs Better Auth `"user"`)**:
   - Better Auth manages `"user"`, `"session"`, `"account"`, `"verification"`, while application tables (`platform_accounts`, `goals`, `institution_members`, `sync_jobs`, etc.) reference `users(id)`. Multiple routes (`api.routes.ts:57-70`, `syncJob.service.ts:127-132`, `auth.routes.ts`) perform manual `INSERT INTO users ... ON CONFLICT DO NOTHING` synchronization. If a route misses this sync, foreign-key violations (`23503`) occur.
3. **P2 — Legacy Replication & Ownership Tables Still Created in `002_ownership_and_outbox`**:
   - `ownership_state`, `replication_state`, `replication_outbox`, `replication_dead_letter` are still created on fresh PostgreSQL databases despite retirement of multi-server replication.
4. **P2 — Tight `PG_CONNECT_TIMEOUT_MS=5000` for Neon Auto-Suspend**:
   - Neon PostgreSQL cold starts after auto-suspend can exceed 5 seconds; `connectionTimeoutMillis: 5000` may cause transient `503` failures on first request after idle.
5. **P3 — No Automated Backup/Restore Verification Script for Neon**:
   - `scripts/backup-sqlite.mjs` exists for SQLite; Neon backup relies on manual `pg_dump` documented in `docs/PRODUCTION_RUNBOOK.md`.
