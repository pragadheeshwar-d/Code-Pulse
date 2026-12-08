# CodePulse — Backend Implementation Audit

**Audit Date:** 2026-12-07  
**Target Hosting:** Instabox.sh (Firecracker Debian Linux micro-VM)  
**Frontend:** Vercel (`https://codepulse.vercel.app`) — unchanged per backend-only scope

---

## 1. Current Architecture

CodePulse has two parallel backend implementations in the repository:
1. **Cloudflare Worker (`worker/`):** Hono + Cloudflare D1 (`codepulse-db`) + `ASSETS` + 12-hour Cron (`0 */12 * * *`), deployed via [`wrangler.jsonc`](file:///d:/Progress%20Tracker/wrangler.jsonc).
2. **Node.js Express Backend (`backend/`):** Express 4.21 + TypeScript + `node:sqlite` (`DatabaseSync` in WAL mode) + `better-auth` + `node-cron` + `helmet` + `express-rate-limit`, with 12 Vitest suites in `backend/tests/`.

---

## 2. Existing Completed Features in `backend/`

- **Authentication (`backend/src/auth/auth.ts`, `routes/auth.routes.ts`, `middleware/auth.middleware.ts`):**
  - Better Auth (`toNodeHandler(auth)`) with `bearer()`, email/password, email verification, password reset, and Google OAuth.
  - Custom `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout` endpoints.
- **Platform Collectors (`backend/src/collectors/`):**
  - `leetcode.collector.ts`, `codechef.collector.ts`, `geeksforgeeks.collector.ts`, `codeforces.collector.ts`, `atcoder.collector.ts`.
- **Profile Ownership Verification (`backend/src/verification/`):**
  - `CP-...` 128-bit cryptographic challenge tokens, HMAC-SHA256 storage, 15-minute expiration, 5-attempt lockout, cooldown, and per-platform adapters.
- **Core API & Domain Routes (`backend/src/routes/api.routes.ts`, `domain.routes.ts`, `practice.routes.ts`):**
  - Profile, Platforms, Sync, Stats/History, Problems, AtCoder Categories, Activity, Goals, Contests, Analytics, Sync Logs, GitHub (`/api/github`, `/api/github/connect`, `/api/github`), and Smart Practice Hub (`/api/practice/*`).
- **Scheduled Jobs & Maintenance (`backend/src/jobs/sync.job.ts`, `db/maintenance.ts`):**
  - `node-cron` 30-minute evaluation cycle honoring per-user `auto_sync_interval` (`6h`, `12h`, `24h`, `manual`) + daily `03:00 UTC` maintenance pruning.

---

## 3. Missing Features, Drift & Critical Bugs Identified

1. **Missing AtCoder Route Aliases (`backend/src/routes/api.routes.ts`):**
   - `worker/routes/api.ts` exposes 5 `/platforms/atcoder/*` aliases (`/connect`, `/verification/start`, `/verification/check`, `/verification/status`, `/disconnect`) that are absent in `backend/src/routes/api.routes.ts`.
2. **Optional `ATCODER_VERIFIER_URL` Delegation (`backend/src/verification/verification.service.ts`):**
   - `worker/services/verification.ts` supports delegating AtCoder verification to an external HMAC-SHA256 signed microservice when `ATCODER_VERIFIER_URL` is configured. `backend/` lacks this optional delegation.
3. **Missing Database Indexes (`backend/src/db/schema.ts`):**
   - `worker/db/schema.ts` defines 37 indexes; `backend/src/db/schema.ts` defines 30. Nine lookup/composite indexes are missing in `backend/`: `idx_activity_records_user_platform_date`, `idx_platform_accounts_user_status`, `idx_practice_problems_ext_id`, `idx_practice_problems_lower_slug`, `idx_problems_platform_external`, `idx_stat_snapshots_account_rec`, `idx_stat_snapshots_user_platform_rec`, `idx_user_email`, `idx_user_problems_user_problem`.
4. **Database Directory Creation Bug (`backend/src/db/database.ts`):**
   - When `DATABASE_PATH` points to a non-existent file inside a new persistent directory (e.g. `/data/codepulse/codetrack.sqlite` on Instabox.sh), `getDb()` passes `DATABASE_PATH` directly to `new DatabaseSync(dbPath)` without ensuring the parent directory exists (`fs.mkdirSync(..., { recursive: true })`), which fails with `SQLITE_CANTOPEN`.
5. **Hardcoded Fallback Secret in VerificationService (`backend/src/verification/verification.service.ts`):**
   - `getVerificationSecret()` falls back to `'codepulse_ownership_verification_default_hmac_secret_2026'` even when `NODE_ENV === 'production'`. Must throw in production if no secret is configured.
6. **Cross-Origin Cookie & CORS Configuration (`backend/src/auth/auth.ts`, `backend/src/app.ts`):**
   - `sameSite: 'lax'` drops Better Auth session cookies on cross-origin requests from `https://codepulse.vercel.app`. Production must use `sameSite: 'none', secure: true`, and `CORS_ORIGIN` should support comma-separated origins.
7. **Server Binding & Timeouts (`backend/src/server.ts`):**
   - `app.listen(PORT)` does not explicitly bind `0.0.0.0` or configure `requestTimeout` / `keepAliveTimeout` / `headersTimeout` for reverse-proxy deployments.
8. **Cron Overlap & Timeout Protection (`backend/src/jobs/sync.job.ts`):**
   - Lacks an overlap mutex (`isSyncRunning`), per-user sync timeout, and retry/backoff on transient upstream failures.
9. **D1 Migration & Backup Tooling:**
   - `scripts/` lacks a repeatable D1-export-to-SQLite migration & validation script and an online SQLite backup/restore verification script.

---

## 4. Database & Instabox.sh Compatibility

- **Instabox.sh Capabilities (Verified via Official Documentation):**
  - Firecracker Debian Linux micro-VMs (4 vCPU, 8 GiB RAM, 20 GiB disk) with root (`sudo`) access and Node.js support.
  - **Persistent Storage:** `/data` and `/data/home` persist across pauses, stops, and restarts.
  - **Networking & HTTPS:** `instabox port publish <machine-name> <port>` exposes internal HTTP ports via an automatic public HTTPS proxy URL.
  - **Lifecycle:** Machines auto-pause after ~30 minutes of idle time and wake sub-secondly on incoming HTTP requests or SSH. (Because auto-pause can pause in-process `node-cron`, documentation must cover both in-process `node-cron` and optional external HTTP cron trigger / keep-alive considerations.)
- **Selected Database:** **SQLite (`node:sqlite` `DatabaseSync` in WAL mode)** stored under `/data/codepulse/codetrack.sqlite` — 100% SQL-compatible with Cloudflare D1, zero daemon overhead, atomic online backups, and already wired into `backend/` and `better-auth`.

---

## 5. Recommended Target Architecture

- **Frontend:** Remains on Vercel (`https://codepulse.vercel.app`).
- **Backend + DB:** `backend/` running on Node.js 22 LTS on Instabox.sh Debian Linux, listening on `0.0.0.0:${PORT:-5000}`, managed by `systemd` or PM2, with persistent SQLite WAL database under `/data/codepulse/codetrack.sqlite`.
