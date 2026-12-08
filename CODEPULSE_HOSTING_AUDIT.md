# CodePulse — Complete Existing Project & Hosting Audit

**Audit Date:** 2026-12-07  
**Scope:** Full repository inspection (`frontend/`, `worker/`, `backend/`, `database/`, `services/atcoder-verifier/`, `.github/workflows/`, `wrangler.jsonc`, `package.json`)  
**Status:** Read-only audit complete. No production resources modified.

---

## 1. Executive Summary

CodePulse currently has **two parallel backend implementations** in the repository:
1. **Production Runtime (`worker/`)**: A Hono-based Cloudflare Worker (`worker/index.ts`) deployed via `wrangler.jsonc` to `https://codepulse.praga.workers.dev`, backed by Cloudflare D1 (`codepulse-db`) and Cloudflare Static Assets (`./frontend/dist`).
2. **Legacy / Local Node.js Backend (`backend/`)**: A full Express + TypeScript + `node:sqlite` (`DatabaseSync`) + `better-auth` + `node-cron` backend (`backend/src/server.ts`, `backend/src/app.ts`) that already mirrors almost all Worker functionality, plus 12 Vitest test suites (`backend/tests/`).

Because `worker/` received recent production updates (e.g., AtCoder route aliases, external `ATCODER_VERIFIER_URL` HMAC-signed verification support, `backfillCompanyMappings` in `PracticeService`, and 9 additional D1 indexes), `backend/` has **minor feature, route, index, and response-shape drift** that must be reconciled during migration.

---

## 2. Current Architecture

### 2.1 Production Request Path (Cloudflare)
- **Config:** [`wrangler.jsonc`](file:///d:/Progress%20Tracker/wrangler.jsonc)
  - Entry point: `worker/index.ts` (`compatibility_date: 2026-09-28`, `nodejs_compat`)
  - Static SPA hosting: `ASSETS` binding serving `./frontend/dist` with `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*", "/health"]`.
  - Database: Cloudflare D1 (`DB` binding, `database_name: "codepulse-db"`, `database_id: "43e1f4b1-a144-4a51-817d-eb8831e0b690"`).
  - Cron Trigger: `"0 */12 * * *"` (every 12 hours), invoking `scheduled()` in `worker/index.ts`.
  - CI/CD: [`.github/workflows/deploy-worker.yml`](file:///d:/Progress%20Tracker/.github/workflows/deploy-worker.yml) builds `frontend/` and runs `npx wrangler deploy`.

### 2.2 Frontend (`frontend/`)
- **Framework & Build:** React `^18.3.1`, TypeScript `~5.7.3`, Vite `^6.1.0`, Tailwind CSS `^3.4.17`, Recharts `^2.15.1`, `better-auth` `^1.7.7` (`better-auth/react`).
- **Routing:** Custom pathname-based tab state (`NAV_TO_PATH` in [`frontend/src/App.tsx`](file:///d:/Progress%20Tracker/frontend/src/App.tsx)) with lazy-loaded pages (`DashboardPage`, `PlatformsPage`, `ProblemsPage`, `AnalyticsPage`, `GoalsPage`, `ContestsPage`, `ActivityPage`, `SettingsPage`, `GitHubPage`, `PracticeRecommendationsPage`, `PracticePatternsPage`, `PracticeCollectionsPage`, `PracticeAllProblemsPage`).
- **API Client:** Centralized in [`frontend/src/services/api.ts`](file:///d:/Progress%20Tracker/frontend/src/services/api.ts) (`VITE_API_URL || VITE_API_BASE_URL || '/api'`), sending `credentials: 'include'` and `Authorization: Bearer <token>` from `sessionStorage` (`codepulse_session_token`).
- **Auth Client:** [`frontend/src/lib/auth-client.ts`](file:///d:/Progress%20Tracker/frontend/src/lib/auth-client.ts) (`createAuthClient` from `better-auth/react`).
- **Existing Vercel Config:** [`frontend/vercel.json`](file:///d:/Progress%20Tracker/frontend/vercel.json) currently contains a hardcoded stale rewrite to `https://5000-agrd62twl2xmv7tpvombyuypby.instabox.tech/api/:path*`.

### 2.3 Worker Backend (`worker/`) vs Express Backend (`backend/`)

| Area | Cloudflare Worker (`worker/`) | Express Backend (`backend/`) | Drift / Migration Notes |
|---|---|---|---|
| **HTTP Framework** | Hono (`worker/index.ts`) | Express (`backend/src/app.ts`) | Express already implements all 4 route groups (`/api/auth`, `/api`, `/api/practice`, `/health`). |
| **Database** | Cloudflare D1 (`D1Database` async API) | `node:sqlite` (`DatabaseSync` sync API, WAL mode) | Same 31 tables; Worker has 9 extra indexes; Backend has 1 extra unique partial index (`idx_verified_platform_account`). |
| **Authentication** | Custom Hono routes (`worker/routes/auth.ts`) + `jose` JWT + D1 `"session"` table | `better-auth` (`toNodeHandler(auth)` + `bearer()`) + custom `/register`, `/login`, `/me`, `/logout` (`auth.routes.ts`) + `jsonwebtoken` | Express `better-auth` uses `sameSite: 'lax'` cookies—must be updated to `sameSite: 'none', secure: true` in production for cross-origin Vercel → Instabox requests. |
| **Platform Collectors** | `leetcode`, `codechef`, `geeksforgeeks`, `codeforces`, `atcoder` (`worker/collectors/`) | Same 5 collectors (`backend/src/collectors/`) | Minor size/logic differences to reconcile (especially `atcoder.collector.ts` and `codeforces.collector.ts`). |
| **Profile Verification** | `CP-...` 128-bit token + SHA-256 hash; supports external `ATCODER_VERIFIER_URL` HMAC-SHA256 microservice (`services/atcoder-verifier/`) | `CP-...` 128-bit token + SHA-256 hash + modular `verification/adapters/*` | Express `api.routes.ts` is missing the 5 `/platforms/atcoder/*` route aliases present in `worker/routes/api.ts`, and `verification.service.ts` does not yet have optional `ATCODER_VERIFIER_URL` delegation. |
| **GitHub Integration** | `worker/routes/domain.ts` + `worker/services/github.ts` (`GET /api/github`, `POST /api/github/connect`, `DELETE /api/github`) | `backend/src/routes/domain.routes.ts` + `backend/src/utils/github.ts` | Both exist; Express also supports `GITHUB_CLIENT_ID` OAuth URL hint. |
| **Domain Routes** | `worker/routes/domain.ts` | `backend/src/routes/domain.routes.ts` | Response shape drift on `/streaks`, `/progress`, `/users`, and `/leetcode`..`/atcoder` (e.g. `currentStreak` vs `current_streak`). Must align with frontend expectations. |
| **Practice Hub** | `worker/routes/practice.ts`, `worker/services/practice.ts`, `catalogSync.ts` | `backend/src/routes/practice.routes.ts`, `practice.service.ts`, `catalogSync.service.ts` | Worker `practice.ts` (83 KB) has `backfillCompanyMappings()` and async D1 patterns vs Backend `practice.service.ts` (69 KB). Reconcile missing methods/fixes. |
| **Scheduled Jobs** | `wrangler.jsonc` `0 */12 * * *` → `scheduled()` in `worker/index.ts` | `node-cron` (`*/30 * * * *` per-user interval check + `0 3 * * *` maintenance) in `backend/src/jobs/sync.job.ts` | Express scheduler is richer (supports user `6h`/`12h`/`24h`/`manual` settings), but needs overlap lock, execution timeout, and retry/backoff. |
| **File Uploads / Storage** | None (all user/problem/practice data is in DB) | None (`backend/data/codetrack.sqlite` is the only persistent file) | No object/blob storage migration required. |
| **Email Delivery** | Brevo HTTP API (`worker/services/email.ts`) | Brevo (`backend/src/email/brevo.ts`) + Resend (`resend.ts`) | Express uses Brevo in `auth.ts` with console fallback in dev. |
| **Security & Middleware** | Basic security headers + permissive CORS (`origin: (origin) => origin || '*'`) | `helmet`, `cors` (origin allowlist), `express-rate-limit` (general, auth, verification), `1mb` JSON limit, `errorHandler` | Express security posture is significantly stronger; needs `FRONTEND_URL=https://codepulse.vercel.app` and `sameSite: 'none'` for cross-site cookies. |

---

## 3. Dependency Map: Cloudflare Workers & D1

Components in `worker/` currently coupled to Cloudflare:
1. **`D1Database` (`@cloudflare/workers-types`)**: Used across `worker/db/schema.ts`, `worker/middleware/auth.ts`, `worker/routes/*.ts`, and `worker/services/*.ts` via `.prepare(...).bind(...).first() / .all() / .run() / .batch()`.
2. **Worker Bindings (`AppEnv['Bindings']` in `worker/types.ts`)**: `DB`, `ASSETS`, `JWT_SECRET`, `BETTER_AUTH_SECRET`, `SESSION_SECRET`, `NODE_ENV`, `BETTER_AUTH_URL`, `FRONTEND_URL`, `BACKEND_URL`, `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `BREVO_FROM_NAME`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_USERNAME`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ATCODER_VERIFIER_*`.
3. **Worker Fetch & Scheduled Handlers (`worker/index.ts`)**: `app.fetch`, `c.env.ASSETS.fetch(c.req.raw)`, `scheduled(event, env, ctx)`.
4. **Web Crypto / `jose` in Worker**: `worker/routes/auth.ts` and `worker/middleware/auth.ts` use Web Crypto (`crypto.subtle`) and `jose` for Edge compatibility.

**Key Finding:** Because `backend/` already implements the Node.js equivalents (`node:sqlite`, `process.env`, Express routers, `better-auth`, `node-cron`, `helmet`, `express-rate-limit`), we do **not** need to port Hono/D1 from scratch. Instead, we **promote `backend/` to the primary production backend** and **port the delta** from `worker/` into `backend/`.

---

## 4. Database Dependency Analysis

- **Tables:** 31 tables in both `worker/db/schema.ts` and `backend/src/db/schema.ts` (100% table parity).
- **Migrations:** 11 SQL migration files in `database/migrations/` (`001_initial_schema.sql` through `011_problem_sets_sections.sql`) + `migrate.js`.
- **Indexes:** `worker/db/schema.ts` defines 37 indexes; `backend/src/db/schema.ts` defines 30 indexes. Missing in `backend/`: 9 performance/lookup indexes (`idx_activity_records_user_platform_date`, `idx_platform_accounts_user_status`, `idx_practice_problems_ext_id`, `idx_practice_problems_lower_slug`, `idx_problems_platform_external`, `idx_stat_snapshots_account_rec`, `idx_stat_snapshots_user_platform_rec`, `idx_user_email`, `idx_user_problems_user_problem`).
- **SQL Dialect:** 100% SQLite-compatible (`PRAGMA`, `datetime('now', ...)`, `ON CONFLICT ... DO UPDATE`, `INSERT OR IGNORE`, `ROW_NUMBER() OVER (...)`).

---

## 5. Automated Tests Status (Local Audit Run)

Ran `npm.cmd test` in `backend/` (`vitest run --fileParallelism=false` on Node `v26.13.1`):
- **7 of 12 test files passed (54 tests)**, including `auth.system.test.ts`, `database.concurrency.test.ts`, `gfg.verification.test.ts`, `integration.test.ts`, `maintenance.execution.test.ts`, `motivation.test.ts`, `practice.hub.test.ts`, `security.penetration.test.ts`, `unit.test.ts` (note: 5 files failed with `connect EACCES 127.0.0.1:<port>` solely because the agent sandbox blocks loopback TCP socket connections when tests call `app.listen(0)` + `fetch('http://localhost:...')`).

---

## 6. Risks, Blockers & Files Requiring Changes

### Risks & Blockers
1. **Cross-Origin Auth Cookies:** Vercel (`codepulse.vercel.app`) and Instabox.sh (`api.<host>`) are cross-site. `better-auth` `sameSite: 'lax'` cookies will be dropped by browsers on cross-origin `fetch`. Must use `sameSite: 'none', secure: true` in production + Bearer token support.
2. **Stale `frontend/vercel.json`:** Currently rewrites `/api/*` to a hardcoded `instabox.tech` URL. Must be removed or updated so Vercel Hobby's 10s proxy timeout does not break `/api/sync`, and the frontend uses `VITE_API_BASE_URL` directly.
3. **Instabox.sh Networking Uncertainty:** Public IPv4, static IP, inbound ports 80/443, and built-in hostname/TLS capabilities on Instabox.sh have not yet been verified on the target VM.
4. **Google OAuth Redirect URI:** Must be updated in Google Cloud Console to `https://<verified-backend-hostname>/api/auth/callback/google`.
5. **Scraper / External API Reliability:** LeetCode GraphQL, CodeChef HTML, GFG API, Codeforces API, and AtCoder (which sometimes returns HTTP 403 to datacenter IPs) require timeouts, user-agent headers, and graceful error isolation.

### Files Requiring Changes (Local Implementation Phase)
- `backend/src/db/schema.ts` — Add the 9 missing indexes from `worker/db/schema.ts`.
- `backend/src/routes/api.routes.ts` — Add `/platforms/atcoder/*` route aliases.
- `backend/src/routes/domain.routes.ts` — Align response shapes with `worker/routes/domain.ts` where needed.
- `backend/src/services/practice.service.ts` — Port `backfillCompanyMappings()` and any missing methods from `worker/services/practice.ts`.
- `backend/src/verification/verification.service.ts` — Add optional `ATCODER_VERIFIER_URL` HMAC-signed delegation if configured.
- `backend/src/auth/auth.ts` — Configure cross-origin cookie attributes (`sameSite: 'none'`, `secure: true` in production) and `trustedOrigins`.
- `backend/src/jobs/sync.job.ts` — Add overlap lock, per-user/platform timeout, retry/backoff, and structured logging.
- `backend/src/app.ts` & `backend/src/server.ts` — Request timeouts, structured logging, graceful shutdown hardening.
- `frontend/vercel.json` — Remove hardcoded stale `instabox.tech` rewrite; keep SPA fallback rewrite.
- `frontend/src/services/api.ts` & `frontend/src/lib/auth-client.ts` — Ensure clean `VITE_API_BASE_URL` / `VITE_API_URL` resolution and graceful network/downtime error handling.
- `.env.example` & `backend/.env.example` — Document all required production variables safely.
