# 23 — Consolidated Findings Register

All 25 findings below are grounded in files read and commands executed during this audit.

---

### F-001 — Unauthenticated `user_default` Fallback on Core API & Domain Routes
- **Severity**: P0 — Critical
- **Category**: Authentication & Access Control
- **Verification status**: Confirmed (Isolated HTTP probe + static review)
- **Affected file**: `backend/src/middleware/auth.middleware.ts`, `backend/src/routes/api.routes.ts`, `backend/src/routes/domain.routes.ts`
- **Line number**: `auth.middleware.ts:171`, `api.routes.ts:26`, `domain.routes.ts:14`
- **Affected component**: Backend API & Domain Routers
- **Description**: `resolveAuth` falls back to `DEFAULT_USER_ID = 'user_default'` for unauthenticated requests. 21+ `GET` endpoints across `api.routes.ts` and `domain.routes.ts` rely solely on `resolveAuth` without `requireAuth`.
- **Evidence**: Isolated probe `GET /api/users` -> `200`, `GET /api/profile` -> `200`, `GET /api/stats` -> `200` without `Authorization` or `Cookie`.
- **Reproduction steps**: Start backend and send `GET /api/stats` or `GET /api/users` without auth headers.
- **Expected behavior**: Unauthenticated requests to user-scoped endpoints return `401 UNAUTHENTICATED`.
- **Actual behavior**: Returns `200 OK` scoped to `user_default`.
- **Root cause**: Legacy single-user `DEFAULT_USER_ID` fallback retained in `resolveAuth`.
- **User impact**: Any anonymous caller can read `user_default` profile, stats, goals, and platform data if populated.
- **Production impact**: OWASP API1/API2 broken access control release blocker.
- **Recommended remediation**: Remove `DEFAULT_USER_ID` fallback from `resolveAuth` and enforce `requireAuth` on all user-scoped `GET` routes.
- **Estimated effort**: 1 day.
- **Dependencies**: Frontend unauthenticated state handling.
- **Acceptance criteria**: All user-scoped endpoints return `401` when unauthenticated.
- **Required regression tests**: Anonymous `GET` matrix returning `401` for `/api/users`, `/api/profile`, `/api/stats`, `/api/goals`, `/api/platforms`.

---

### F-002 — Unhandled Promise Rejection in `SyncJobService` on Pool Disconnect
- **Severity**: P0 — Critical
- **Category**: Synchronization & Reliability
- **Verification status**: Confirmed (`npm test` exit code `1`)
- **Affected file**: `backend/src/services/syncJob.service.ts`, `backend/src/server.ts`
- **Line number**: `syncJob.service.ts:359`
- **Affected component**: Background Sync Worker & Graceful Shutdown
- **Description**: `enqueueSyncJob()` launches `processSyncJob()` in the background without tracking/draining the promise on shutdown. When `postgresAdapter.disconnect()` closes the pool, in-flight `updatePlatformStatus()` throws `Error: Cannot use a pool after calling end on the pool`.
- **Evidence**: `backend-test.log`: `Vitest caught 1 unhandled error... Error: Cannot use a pool after calling end on the pool at SyncJobService.updatePlatformStatus (src/services/syncJob.service.ts:359:21)` originating in `tests/single_backend_architecture.test.ts`; `TEST_EXIT=1`.
- **Reproduction steps**: Run `cd backend && npm test`.
- **Expected behavior**: Graceful shutdown drains active sync jobs before closing `pg.Pool`; test suite exits `0`.
- **Actual behavior**: Unhandled rejection crashes/fails Vitest (`exit 1`).
- **Root cause**: Missing in-flight job promise registry and shutdown drain barrier.
- **User impact**: Interrupted sync jobs during server restart can leave unhandled errors.
- **Production impact**: Unclean shutdowns and failing CI test gate.
- **Recommended remediation**: Track active `processSyncJob` promises in `SyncJobService` and await `drain()` before `postgresAdapter.disconnect()`.
- **Estimated effort**: 0.5–1 day.
- **Dependencies**: None.
- **Acceptance criteria**: `cd backend && npm test` exits `0` with 0 unhandled errors across 2 consecutive runs.
- **Required regression tests**: Shutdown-during-active-sync test in `single_backend_architecture.test.ts`.

---

### F-003 — Conflicting Two-Server Rolling & Cloudflare Gateway CI/CD Deployment
- **Severity**: P0 — Critical
- **Category**: Architecture & CI/CD
- **Verification status**: Confirmed (File inspection)
- **Affected file**: `.github/workflows/deploy.yml`, `.github/workflows/ci.yml`, `.env.example`, `backend/src/app.ts`
- **Line number**: `deploy.yml:1-88`, `ci.yml:39-47`, `app.ts:138`
- **Affected component**: Deployment Pipelines & Origin Middleware
- **Description**: `deploy.yml` still deploys `codepulse1` (Server B), `gateway-worker` (Cloudflare Worker), and `codepulse` (Server A). `ci.yml` still tests `gateway-worker`. `.env.example` still specifies `DEPLOYMENT_MODE=active-active` and `GATEWAY_ORIGIN_SECRET`. `app.ts:138` mounts `verifyGatewayOrigin` which blocks direct Vercel -> InstaBox requests with `403` if `GATEWAY_ORIGIN_SECRET` is set.
- **Evidence**: Direct read of `.github/workflows/deploy.yml`, `ci.yml`, `.env.example`, and `backend/src/app.ts`.
- **Reproduction steps**: Inspect `.github/workflows/deploy.yml` or set `GATEWAY_ORIGIN_SECRET` and send a direct request.
- **Expected behavior**: Single InstaBox backend + Vercel frontend deployment with no Cloudflare Worker or multi-server routing.
- **Actual behavior**: Multi-server + Cloudflare Gateway deployment remains active in `deploy.yml`.
- **Root cause**: Incomplete cleanup of V2 active-active architecture.
- **User impact**: Risk of deploying incompatible topology or blocking all API traffic with `403`.
- **Production impact**: Release blocker.
- **Recommended remediation**: Rewrite `deploy.yml` for single InstaBox + Vercel; remove `gateway-worker` from `ci.yml`; remove `verifyGatewayOrigin` from `app.ts`; align `.env.example`.
- **Estimated effort**: 1 day.
- **Dependencies**: None.
- **Acceptance criteria**: CI/CD and `.env.example` match single-backend architecture.
- **Required regression tests**: Verify direct Vercel -> InstaBox request succeeds without gateway headers.

---

### F-004 — High-Severity Vulnerability in `better-auth@^1.7.7`
- **Severity**: P1 — High | **Status**: Confirmed (`npm audit`) | **Files**: `backend/package.json`, `frontend/package.json` | **Description**: `npm audit` flags High-severity advisory in `better-auth`, causing `.github/workflows/security.yml` to fail (`exit 1`). **Remediation**: Upgrade `better-auth` to patched version and re-run `npm audit` + auth tests.

### F-005 — PostgreSQL vs. SQLite Schema Drift & Dual User Tables (`users` vs `"user"`)
- **Severity**: P1 — High | **Status**: Confirmed (`inspect_db.mjs`) | **Files**: `backend/src/db/postgres-schema.ts`, `database/migrations/*.sql` | **Description**: 8 tables exist only in SQLite migrations, 18 only in PG; `users` and `"user"` are synced ad-hoc in application code. **Remediation**: Consolidate on `postgres-schema.ts` and unify/FK-link user identity cleanly.

### F-006 — Active `sqliteAdapter.connect()` Fallback in `backend/src/app.ts`
- **Severity**: P1 — High | **Status**: Confirmed | **Files**: `backend/src/app.ts:24-26, 206-247` | **Description**: `createApp()` and `/health/ready` still branch to `sqliteAdapter`. **Remediation**: Restrict SQLite to explicit test-only harness, not production `app.ts`.

### F-007 — Raw `err.message` Leaked in 500 Responses
- **Severity**: P1 — High | **Status**: Confirmed | **Files**: `backend/src/routes/portal.routes.ts`, `backend/src/routes/leaderboard.routes.ts` | **Description**: Route catch blocks return `err.message` directly with status 500, bypassing `errorHandler` production sanitization. **Remediation**: Forward errors via `next(err)` to `errorHandler`.

### F-008 — Legacy `POST /api/auth/login` Bypasses `emailVerified` Check
- **Severity**: P1 — High | **Status**: Confirmed | **Files**: `backend/src/routes/auth.routes.ts:125-171` | **Description**: Unlike Better Auth (`requireEmailVerification: true`), legacy `/login` issues JWTs without checking `emailVerified`. **Remediation**: Enforce `emailVerified` or retire legacy `/login`.

### F-009 — Weak Minimum Password Length (`6` Characters)
- **Severity**: P1 — High | **Status**: Confirmed | **Files**: `backend/src/auth/auth.ts:68`, `backend/src/routes/auth.routes.ts:17` | **Description**: Allows 6-char passwords. **Remediation**: Increase minimum to 8–12 characters.

### F-010 — Zero React `ErrorBoundary` Components in Frontend
- **Severity**: P1 — High (Suspected runtime crash risk) | **Status**: Confirmed (Static scan) | **Files**: `frontend/src/` | **Description**: 0 `ErrorBoundary` implementations across 79 frontend files. **Remediation**: Add root and route-level `ErrorBoundary` components.

### F-011 — `trustedOrigins` & CORS Always Allow `localhost` in Production
- **Severity**: P2 — Medium | **Status**: Confirmed | **Files**: `backend/src/app.ts:53-56`, `backend/src/auth/auth.ts:51-54` | **Remediation**: Gate localhost origins behind `!isProduction`.

### F-012 — Oversized `charts-vendor` Chunk (`569.04 kB`) & `ProfilePage.tsx` Import Conflict
- **Severity**: P2 — Medium | **Status**: Confirmed (`vite build`) | **Files**: `frontend/src/App.tsx:16`, `frontend/src/pages/CodePulseCardPage.tsx` | **Remediation**: Move `deriveUsernameHandle` to `frontend/src/utils/` and split Recharts chunk.

### F-013 — Missing Retry Logic in LeetCode, CodeChef, and GeeksforGeeks Collectors
- **Severity**: P2 — Medium | **Status**: Confirmed | **Files**: `backend/src/collectors/leetcode.collector.ts`, `codechef.collector.ts`, `geeksforgeeks.collector.ts` | **Remediation**: Use `fetchWithRetry` consistently.

### F-014 — Legacy Replication & Ownership Tables Created in PG Migration `002`
- **Severity**: P2 — Medium | **Status**: Confirmed | **Files**: `backend/src/db/postgres-schema.ts` | **Description**: `ownership_state`, `replication_state`, `replication_outbox`, `replication_dead_letter` still created.

### F-015 — Unbounded `LeetCodeCollector.questionMetaCache` Map
- **Severity**: P2 — Medium | **Status**: Confirmed | **Files**: `backend/src/collectors/leetcode.collector.ts:7` | **Remediation**: Add max-size LRU/TTL eviction.

### F-016 — Disabled Backend CSP (`helmet({ contentSecurityPolicy: false })`)
- **Severity**: P2 — Medium | **Status**: Confirmed | **Files**: `backend/src/app.ts:26` | **Remediation**: Configure strict API CSP headers.

### F-017 — Test Isolation Leak: `tests/settings.test.ts` Hits Live `api.brevo.com`
- **Severity**: P2 — Medium | **Status**: Confirmed (`backend-test.log`) | **Files**: `backend/tests/settings.test.ts`, `backend/src/email/brevo.ts` | **Remediation**: Disable/mock external Brevo HTTP calls when `NODE_ENV=test`.

### F-018 — Tight `PG_CONNECT_TIMEOUT_MS=5000` for Neon Auto-Suspend
- **Severity**: P2 — Medium (Suspected) | **Status**: Suspected | **Files**: `backend/src/db/adapter/postgres.adapter.ts:23` | **Remediation**: Increase default to `10000`–`15000` ms.

### F-019 — Fragile HTML Regex Scraping in CodeChef & GeeksforGeeks Collectors
- **Severity**: P3 — Low | **Status**: Confirmed | **Files**: `codechef.collector.ts`, `geeksforgeeks.collector.ts`.

### F-020 — Excessive `: any` / `as any` Usage (443 occurrences) & 31 `console.log`s
- **Severity**: P3 — Low | **Status**: Confirmed | **Files**: `backend/src/`, `frontend/src/`.

### F-021 — Root Clutter & Untracked Sensitive File (`Server SSH.txt`, `foodbridge_paragraphs_dump.txt`)
- **Severity**: P3 — Low | **Status**: Confirmed | **Files**: Repository root.

### F-022 — `scripts/audit-backend-writes.mjs` Fails on Windows Without `rg`
- **Severity**: P3 — Low | **Status**: Confirmed (`spawnSync rg ENOENT`).

### F-023 — Documentation Drift (`README.md`, `FINAL_PRODUCTION_READINESS_REPORT.md`, `PRODUCTION_RUNBOOK.md`)
- **Severity**: P4 — Informational | **Status**: Confirmed.

### F-024 — Duplicate `vercel.json` at Root and `frontend/vercel.json`
- **Severity**: P4 — Informational | **Status**: Confirmed.

### F-025 — `gateway-worker/` & `services/memory-node/` Uninstalled Locally (Blocked Tests)
- **Severity**: P4 — Informational | **Status**: Confirmed.
