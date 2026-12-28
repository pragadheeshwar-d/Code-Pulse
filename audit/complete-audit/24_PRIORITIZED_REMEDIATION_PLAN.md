# 24 — Prioritized Remediation Plan

> **Note**: Do NOT implement any remediation until explicitly authorized by the user.

## Phase 1 — Critical Security & Data Integrity Fixes (Immediate Blockers)
- **Objective**: Eliminate anonymous `user_default` data exposure and fix the background sync pool-after-end unhandled rejection.
- **Finding IDs**: `F-001`, `F-002`
- **Files**: `backend/src/middleware/auth.middleware.ts`, `backend/src/routes/api.routes.ts`, `backend/src/routes/domain.routes.ts`, `backend/src/services/syncJob.service.ts`, `backend/src/server.ts`
- **Approach**: Remove `DEFAULT_USER_ID` fallback from `resolveAuth` (or require `requireAuth` on all user-scoped `GET` routes); track in-flight `processSyncJob` promises in `SyncJobService` and await `drain()` before `postgresAdapter.disconnect()` in `server.ts` and test `afterAll`.
- **Dependencies**: None. **Risks**: Frontend unauthenticated landing flows must handle `401` gracefully.
- **Required Tests**: Unauthenticated `GET /api/users`, `/api/profile`, `/api/stats`, `/api/goals` return `401`; `npm test` exits `0` with 0 unhandled rejections.
- **Acceptance Criteria**: Zero unauthenticated user-data endpoints; `backend` Vitest suite passes with `exit 0` across 2 consecutive runs.
- **Estimated Effort**: 1–2 days. **Rollback**: Revert middleware/shutdown commits. **Gate**: Security & Vitest exit `0`.

## Phase 2 — Architecture & CI/CD Stabilization
- **Objective**: Align `.github/workflows/deploy.yml`, `ci.yml`, `.env.example`, and `app.ts` with the approved `Vercel -> Single InstaBox -> Neon PostgreSQL` architecture.
- **Finding IDs**: `F-003`, `F-006`, `F-011`
- **Files**: `.github/workflows/deploy.yml`, `.github/workflows/ci.yml`, `.env.example`, `backend/src/app.ts`
- **Approach**: Replace rolling two-server + Cloudflare Worker steps in `deploy.yml` with Vercel + single InstaBox deploy; remove `gateway-worker` from `ci.yml`; remove `verifyGatewayOrigin` and `sqliteAdapter` runtime wiring from `app.ts`; align `.env.example` with `backend/.env.example`.
- **Estimated Effort**: 1 day. **Gate**: `ci.yml` passes without `gateway-worker`; `deploy.yml` matches single-backend topology.

## Phase 3 — Authentication & Dependency Hardening
- **Objective**: Resolve `better-auth` High vulnerability, enforce `emailVerified` on legacy login, raise password minimum length, and sanitize 500 error responses.
- **Finding IDs**: `F-004`, `F-007`, `F-008`, `F-009`
- **Files**: `backend/package.json`, `frontend/package.json`, `backend/src/auth/auth.ts`, `backend/src/routes/auth.routes.ts`, `backend/src/routes/portal.routes.ts`, `backend/src/routes/leaderboard.routes.ts`
- **Estimated Effort**: 1–2 days. **Gate**: `npm audit --omit=dev --audit-level=high` exits `0`.

## Phase 4 — Database & Schema Consolidation
- **Objective**: Reconcile `users` vs `"user"` and SQLite vs PostgreSQL schema drift; archive/remove `002` replication tables via forward migration.
- **Finding IDs**: `F-005`, `F-014`
- **Estimated Effort**: 2–3 days. **Gate**: Isolated PG migration & FK integrity tests pass.

## Phase 5 — Platform Integration & Synchronization Reliability
- **Objective**: Add `fetchWithRetry` to LeetCode, CodeChef, and GFG collectors; bound `LeetCodeCollector.questionMetaCache`; verify `SYNC_JOB_PLATFORMS` completeness.
- **Finding IDs**: `F-013`, `F-015`
- **Estimated Effort**: 1–2 days.

## Phase 6 — Frontend Resilience & Bundle Optimization
- **Objective**: Add React `ErrorBoundary` around root & lazy routes; extract `deriveUsernameHandle` out of `ProfilePage.tsx` into `utils/`; split `charts-vendor` chunk.
- **Finding IDs**: `F-010`, `F-012`
- **Estimated Effort**: 1–2 days.

## Phase 7 — Performance & Neon Cold-Start Tuning
- **Objective**: Increase `PG_CONNECT_TIMEOUT_MS` default for Neon cold starts; verify p95/p99 under sustained load.
- **Estimated Effort**: 0.5–1 day.

## Phase 8 — Testing & Isolation Strengthening
- **Objective**: Stub `BREVO_API_KEY` in `NODE_ENV=test` so tests never hit live `api.brevo.com`; fix `scripts/audit-backend-writes.mjs` Windows compatibility.
- **Estimated Effort**: 1 day.

## Phase 9 — Documentation & Repo Hygiene
- **Objective**: Remove `Server SSH.txt`, `foodbridge_paragraphs_dump.txt`, `scratch/`; update `README.md` and `PRODUCTION_RUNBOOK.md` to migrations `001`–`013`.
- **Estimated Effort**: 0.5 day.

## Phase 10 — Final Independent Verification
- **Objective**: Re-run full build, Vitest (x2), `npm audit`, isolated PG load test, and browser E2E before any production release approval.
- **Estimated Effort**: 1 day.
