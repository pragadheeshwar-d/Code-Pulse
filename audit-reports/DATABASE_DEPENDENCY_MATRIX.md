# Database Dependency Matrix — CodePulse

> **Verification Status**: `PARTIAL` (PostgreSQL migrations `001`–`008` exist, but `getDb()` SQLite calls remain across routes/services).

## 1. Databases Identified
| Database | Mechanism | Purpose | Production Usage | Retireable? |
|---|---|---|---|---|
| **Neon PostgreSQL** | `pg.Pool` (`postgres.adapter.ts`) | Shared primary DB (Auth, SyncJobs, App Schema `001`-`008`, `ownership_state`) | Target single source of truth | No (Target) |
| **Local SQLite (`codetrack.sqlite`)** | `node:sqlite` (`database.ts:getDb()`) | Legacy primary DB & Vitest fixture | Fallback when `DATABASE_URL` unset | **Yes** (keep only for unit/SQLite fixtures if desired) |
| **Local Read Cache (`read-cache.sqlite`)** | `node:sqlite` (`read-cache.ts`) | Ephemeral per-node read-through cache | Optional performance cache | Optional |
| **Cloudflare D1** | `worker/` (deleted in working tree) | Legacy edge worker DB | Retired in working tree | **Yes** (Already deleted) |

## 2. Remaining `getDb()` References in `backend/src/`
Verified via `Select-String -Path "backend\src\**\*.ts" -Pattern "getDb\("`:
- **Routes**: `api.routes.ts` (4), `auth.routes.ts` (3), `domain.routes.ts` (5), `settings.routes.ts` (22)
- **Services**: `analytics.service.ts` (2), `goal.service.ts` (3), `leaderboard.service.ts` (7), `platform.service.ts` (3), `sync.service.ts` (2), `syncJob.service.ts` (6), `verification.service.ts` (5)
- **Middleware & Auth**: `auth.ts` (1), `auth.middleware.ts` (1), `write-admission.middleware.ts` (1)
- **Jobs, Replication & DB**: `sync.job.ts` (1), `maintenance.ts` (1), `ownership.ts` (6), `postgres-fencing.ts` (1), `standby-lifecycle.ts` (1), `sync-manager.ts` (9), `transport.ts` (6), `database.ts` (1), `schema.ts` (1)

> **Note**: Many services/routes now branch on `DATABASE_URL` / `DB_DIALECT === 'postgres'` and use `postgresAdapter`, keeping `getDb()` as a dual-mode fallback. Every remaining `getDb()` path in production routes must be gated or removed before retiring SQLite.
