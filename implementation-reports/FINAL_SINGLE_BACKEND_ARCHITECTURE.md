# CodePulse — Final Single-Backend Architecture Report

## 1. Final Architecture
CodePulse now uses a simplified three-component architecture with zero distributed failover, server rotation, or Cloudflare dependencies:

```
Vercel Frontend (React + TypeScript + Vite)
        │  HTTPS (VITE_API_BASE_URL)
        ▼
Single InstaBox Backend (Node.js + Express + Better Auth)
        │  PostgreSQL TLS (pg.Pool)
        ▼
Neon PostgreSQL (DB_DIALECT=postgres, Migrations 001–010)
```

---

## 2. Removed & Retired Infrastructure Dependencies

### Retired Components (Preserved for Historical Reference Only)
- `gateway-worker/` — Cloudflare API Gateway Worker (`RETIRED.md` added; removed from active frontend/CI/test execution).
- `services/failover-controller/` — Multi-server failover state machine (`RETIRED.md` added; removed from startup & CI).
- `services/failover-proxy/` — Cloudflare Worker 8-state failover proxy (`RETIRED.md` added; removed from active routing).
- `frontend/src/services/primaryDiscovery.ts` — Multi-origin primary discovery client (disconnected from `api.ts` and `auth-client.ts`).
- `backend/src/replication/*` & `backend/src/db/ownership*.ts` — Removed from active `server.ts`, `app.ts`, `write-admission.middleware.ts`, and `auth.ts` runtime paths.

### Removed Runtime / CI / Env Dependencies
- `.github/workflows/deploy.yml`: Replaced Cloudflare Pages deployment (`cloudflare/pages-action@v1`) with Vercel frontend build + single InstaBox backend webhook.
- `.github/workflows/ci.yml`: Removed Cloudflare Pages `_headers` artifact check.
- `backend/src/server.ts`: Removed `AlternationController`, `startOwnershipRenewalWorker`, `NODE_ROLE`, `REPLICATION_FENCING_TOKEN`, and `OWNERSHIP_*` startup requirements.
- `backend/src/app.ts`: Removed `/internal/replication`, `/health/ownership`, `/health/replication`, `/health/memory`, `/health/recovery`, and `/health/standby`.
- `backend/src/middleware/write-admission.middleware.ts`: Removed `NODE_ROLE=standby`, `OWNERSHIP_AUTHORITY_URL`, and `isPrimaryWriteEnabled()` write-blocking checks.
- `.env.example`, `backend/.env.example`, `frontend/.env.example`, `frontend/.env.production`: Removed `VITE_API_GATEWAY_URL`, `VITE_API_CANDIDATES`, `VITE_ENABLE_PRIMARY_DISCOVERY`, `NODE_ID`, `NODE_ROLE`, `WRITE_AUTHORITY_REQUIRED`, and `REPLICATION_*` variables.

---

## 3. Retained Components
- **Frontend (`frontend/`)**: React, TypeScript, Vite, Tailwind CSS, Vercel SPA rewrite (`frontend/vercel.json`).
- **Backend (`backend/`)**: Express API, Better Auth (`bearer()` plugin + cookie sessions), custom `/api/auth/*` endpoints, RBAC (`auth.middleware.ts`), platform collectors, analytics, leaderboard, and in-process AtCoder verification (`backend/src/verification/adapters/atcoder.adapter.ts`).
- **Database (`Neon PostgreSQL`)**: `postgresAdapter`, advisory-locked migrations `001`–`010`, foreign keys, unique constraints, and connection pooling.
- **Auxiliary Services (`services/atcoder-verifier/`, `services/memory-node/`)**: Preserved in repository; not required as separate runtime servers for the single-backend deployment.

---

## 4. Frontend API Configuration
- Standardized on `VITE_API_BASE_URL` (with `VITE_API_URL` supported as fallback) in `frontend/src/services/api.ts`, `frontend/src/lib/auth-client.ts`, and `frontend/src/vite-env.d.ts`.
- Defaults to `/api` (Vite dev proxy) when `VITE_API_BASE_URL` is unset in local development, and appends `/api` cleanly when `VITE_API_BASE_URL=https://<instabox-backend-origin>` is set in Vercel.
- Added `AbortController` request timeout (`25000ms`) and clear error messages for timeouts, network unavailability, and `502`/`503`/`504` responses.
- Credentialed requests (`credentials: 'include'`) and `Authorization: Bearer <token>` headers preserved.

---

## 5. Authentication & CORS Configuration
- `backend/src/auth/auth.ts`: `resolveAuthDatabase()` returns `postgresAdapter.getPool()` directly when PostgreSQL is enabled (no `createFencedAuthPool` ownership-table wrapping).
- `backend/src/app.ts`: CORS `allowedOrigins` uses `FRONTEND_URL`, `BACKEND_URL`, `CORS_ORIGIN`, and localhost dev origins with `credentials: true` and **no wildcard `*`**.
- Production cookies use `SameSite=None; Secure; HttpOnly` (`useSecureCookies: isProduction`), with Better Auth `bearer()` plugin providing token-based fallback if cross-site third-party cookies are restricted by a browser.
- Google OAuth callback URL: `https://<instabox-backend-origin>/api/auth/callback/google`.

---

## 6. Synchronization Safety
- `backend/src/services/syncJob.service.ts`: Retains per-user PostgreSQL advisory locks (`pg_advisory_xact_lock`), atomic `sync_jobs` creation, partial unique index (`idx_sync_jobs_active_user`) duplicate-job prevention (`202 Accepted`), claim tokens, claim generations, renewable leases, stale-worker rejection, transaction rollback, and `recoverExpiredJobs()` on backend startup.
- `backend/src/jobs/sync.job.ts` & `backend/src/server.ts`: Manual-only synchronization by default (`ENABLE_AUTO_SYNC=false`) to preserve Neon compute.

---

## 7. Verification Results (Executed After Final Edits)

### TypeScript & Production Builds
- `backend` TypeScript check (`tsc -p backend/tsconfig.json --noEmit`): **PASS** (0 errors)
- `backend` production build (`tsc -p backend/tsconfig.json`): **PASS** (0 errors)
- `frontend` TypeScript check (`tsc -p frontend/tsconfig.json --noEmit`): **PASS** (0 errors)
- `frontend` production build (`vite build`): **PASS** (built in 15.81s, 2322 modules)
- `services/atcoder-verifier` TypeScript build (`tsc -p services/atcoder-verifier/tsconfig.json`): **PASS** (0 errors)

### Backend Test Suite (`vitest`)
- **Complete Active Regression Suite (`backend/vitest.config.ts`, 27 test files)**: **27/27 files PASS, 137/137 tests PASS** across **2 consecutive full runs** against isolated `embedded-postgres` (PostgreSQL 19.0) and temporary SQLite fixtures.
  - Includes `single_backend_architecture.test.ts` (3/3), `better_auth_postgres_init.test.ts` (4/4), `pg_sync_stale_and_rbac.test.ts` (3/3), `security.penetration.test.ts` (13/13), `auth.system.test.ts` (7/7), `portal_rbac.test.ts` (2/2), `postgres.full_stack.test.ts` (3/3), `postgres.integration.e2e.test.ts` (3/3), `syncJob.test.ts` (3/3).

### Direct Frontend-to-Backend Browser Verification (`http://127.0.0.1:5174` → `http://127.0.0.1:5050`)
- **Desktop (`1280x800`) & Mobile (`390x844`) E2E**:
  - Registration (`POST /api/auth/sign-up/email`) returned `200 OK` immediately (no hang) and rendered `Check your email`.
  - Email verification (`/api/auth/verify-email?...`) redirected to `/verify-email?status=verified` (`200 OK`) and authenticated the user.
  - Dashboard loaded (`GET /api/auth/me` + 11 API GETs all `200 OK`) and **session persisted across page reload**.
  - Created goal (`POST /api/goals` `200 OK`) and verified Platforms, Analytics, Leaderboard, Contests, Problems (`/problems`), and Settings (`/settings`) with zero console, CORS, or `500` errors.
  - Mobile viewport (`390x844`) rendered cleanly with bottom navigation bar and drawer menu.
  - Logout (`POST /api/auth/sign-out` + `POST /api/auth/logout` `200 OK`) returned cleanly to Sign In.

---

## 8. Remaining Phase 3 Defects (Application-Level)
- **None** for local isolated PostgreSQL, SQLite, auth, synchronization, RBAC, and browser workflows.
- **Operator-Dependent Item**: Live Google OAuth round-trip requires production/test `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and registered redirect URI `https://<instabox-backend-origin>/api/auth/callback/google`.

---

## 9. Files Modified / Created
- `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
- `.env.example`, `backend/.env.example`, `frontend/.env.example`, `frontend/.env.production`
- `frontend/src/services/api.ts`, `frontend/src/lib/auth-client.ts`, `frontend/src/vite-env.d.ts`
- `backend/src/server.ts`, `backend/src/app.ts`, `backend/src/auth/auth.ts`, `backend/src/middleware/write-admission.middleware.ts`, `backend/src/db/postgres-fencing.ts`, `backend/src/jobs/sync.job.ts`, `backend/src/services/syncJob.service.ts`
- `backend/vitest.config.ts`, `backend/tests/single_backend_architecture.test.ts`, `backend/tests/postgres.full_stack.test.ts`, `backend/tests/syncJob.test.ts`
- `gateway-worker/RETIRED.md`, `services/failover-controller/RETIRED.md`, `services/failover-proxy/RETIRED.md`
- `docs/PHASE-3-COMPLETION-AUDIT.md`, `implementation-reports/FINAL_PRODUCTION_READINESS_REPORT.md`, `implementation-reports/PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `implementation-reports/CODEPULSE_V2_ACTIVE_ACTIVE_ARCHITECTURE.md`, `implementation-reports/FINAL_SINGLE_BACKEND_ARCHITECTURE.md`

---

## 10. Production Safety Confirmation
- Production Neon PostgreSQL was **not** connected to during testing.
- Production migrations were **not** executed.
- No production data was modified or deleted.
- No production deployment was executed.
- Ignored `.env` file was preserved untouched and no credentials were exposed.
