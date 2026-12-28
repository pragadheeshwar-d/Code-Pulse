# CodePulse — Authentication & Database Initialization Recovery Report

## 1. Better Auth Initialization Root Cause
- **Installed Better Auth Version**: `1.7.7` (`better-auth/plugins` `bearer()`, PostgreSQL `pg.Pool` adapter).
- **Root Cause**: `backend/src/server.ts` statically imported `createApp` from `./app.js` at module load time, which imported `auth` from `./auth/auth.js`. `betterAuth({ database: resolveAuthDatabase(), ... })` executed **before** `bootstrap()` ran `postgresAdapter.connect(databaseUrl)` and `postgresAdapter.runMigrations()`. On an empty PostgreSQL database, Better Auth checked the database before tables existed, logged `Database schema mismatch: Missing tables user, session, account, verification`, and left `POST /api/auth/sign-up/email` hanging/failing.
- **Secondary Factors**:
  - `postgres-schema.ts` created `"user"`, `"session"`, `"account"`, `"verification"` in `001_initial_core_schema`, but lacked Better Auth's recommended lookup indexes (`session_userId_idx`, `account_userId_idx`, `verification_identifier_idx`).
  - `app.ts` mounted `toNodeHandler(auth)` without an async promise rejection catch wrapper, and `/health/ready` only checked `SELECT 1` instead of verifying mandatory auth & app tables.
  - `backend/src/email/brevo.ts` `fetch(BREVO_API_URL, ...)` lacked a request timeout (`AbortSignal.timeout(8000)`).

## 2. Authentication Schema & Startup Fixes Implemented
1. **Forward Migration `011_better_auth_indexes`** (`backend/src/db/postgres-schema.ts`):
   - Preserves `001`–`010` untouched.
   - Creates `session_userId_idx`, `account_userId_idx`, and `verification_identifier_idx` idempotently.
2. **Schema Readiness Verification** (`backend/src/db/adapter/postgres.adapter.ts`):
   - Added `verifyRequiredSchema()` verifying `users`, `platform_accounts`, `sync_jobs`, `user`, `session`, `account`, and `verification` exist in `public`.
3. **Strict Startup Ordering** (`backend/src/server.ts`):
   - 1) Validate environment (`DATABASE_URL`), 2) `postgresAdapter.connect()`, 3) `postgresAdapter.runMigrations()`, 4) `postgresAdapter.verifyRequiredSchema()`, 5) dynamically `import('./app.js')` (initializing `auth` only after all tables exist), 6) mount routes & recover expired sync jobs, 7) `app.listen()`.
4. **Controlled Auth Error Handling & Readiness** (`backend/src/app.ts`, `backend/src/email/brevo.ts`):
   - Wrapped `toNodeHandler(auth)` in `Promise.resolve(...).catch(...)` returning controlled `503` JSON on unexpected failures (no hanging requests, no leaked SQL/credentials/stack traces).
   - Updated `/health/ready` to return `503 AUTH_OR_APP_SCHEMA_UNAVAILABLE` if any mandatory table is missing.
   - Added `AbortSignal.timeout(8000)` to `brevo.ts`.
5. **Default Role Propagation** (`backend/src/routes/api.routes.ts`):
   - `GET /api/profile` now always sets `user.role = legacyUser?.role ?? 'student'` for newly registered Better Auth users.

## 3. SQLite `users.role` Root Cause & Repair
- **Root Cause**: `backend/src/db/schema.ts` defined `CREATE TABLE IF NOT EXISTS users` without the `role` column and had no `ALTER TABLE users ADD COLUMN role` migration, while `GET /api/profile` (`backend/src/routes/api.routes.ts:47`) queried `role` from `users`.
- **Repair**: Added `role TEXT NOT NULL DEFAULT 'student'` to `CREATE TABLE IF NOT EXISTS users` and added an idempotent `PRAGMA table_info(users)` `ALTER TABLE` check in `initializeDatabase()`.
- **Verification**: `tests/security.penetration.test.ts` (13/13 tests, including both previously failing XSS and IDOR profile tests) now **PASS**.

## 4. Institutional Authorization Fix
- **Finding**: `GET /api/professor/students` (`backend/src/routes/portal.routes.ts`) did not validate `institution_id` membership, allowing an admin/professor from Institution A to query Institution B's students.
- **Repair**: Enforced `institution_members` active `('professor', 'admin')` check for `institution_id` queries (returning `403 Cross-institution access denied.`) and scoped unfiltered queries to the caller's active institutions (unless `super_admin`).

## 5. Google OAuth Verification Status
- `backend/src/auth/auth.ts` configures `socialProviders.google` when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, with redirect URI `https://<instabox-backend-origin>/api/auth/callback/google` and `accountLinking.trustedProviders: ['google']`.
- Live Google OAuth provider round-trip was **not** executed locally because real Google OAuth client credentials and a registered redirect URI for the local test origin are operator-provided.

## 6. Production Safety Confirmation
- Zero connections to production Neon PostgreSQL.
- Zero production migrations or deployments executed.
- Ignored `.env` preserved untouched; no credentials exposed.
