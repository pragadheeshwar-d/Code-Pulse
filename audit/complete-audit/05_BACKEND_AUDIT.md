# 05 — Backend Audit

## 1. Entry Points & Initialization (`backend/src/server.ts`, `backend/src/app.ts`)

- **`server.ts`**:
  - Validates `DATABASE_URL` is present, non-`file:`, and starts with `postgres://` or `postgresql://`.
  - Connects `postgresAdapter`, runs `runMigrations()`, verifies `verifyRequiredSchema()`, creates Express app, recovers expired sync jobs once on startup, starts `syncJobService.startRecoveryLoop()`, and listens with `requestTimeout=120000`, `keepAliveTimeout=65000`, `headersTimeout=66000`.
  - Implements `SIGINT`/`SIGTERM`/`uncaughtException` graceful shutdown with `setServerDraining(true)`, 10s force timer, and `postgresAdapter.disconnect()`.
- **`app.ts`**:
  - Configures `trust proxy = 1`, `helmet({ contentSecurityPolicy: false, ... })`, strict CORS allowlist (with localhost origins also included), rate limiters (`generalLimiter` 600/15m, `authLimiter` 30/15m, `verificationLimiter` 45/15m, `metricsLimiter` 30/m), request IDs, and `express.json({ limit: '1mb' })`.
  - Mounts Better Auth (`toNodeHandler(auth)`), `/api/auth` custom router, `/api/admin/metrics`, `domainRouter`, `portalRouter`, `apiRouter`, and `errorHandler`/`notFoundHandler`.

## 2. Confirmed Backend Defects

1. **P0 — Unauthenticated Default-User Fallback (`resolveAuth` -> `DEFAULT_USER_ID = 'user_default'`)**:
   - `backend/src/routes/api.routes.ts:26` and `backend/src/routes/domain.routes.ts:14` apply `router.use(resolveAuth)` which sets `req.userId = 'user_default'` when no auth is provided (`backend/src/middleware/auth.middleware.ts:171`).
   - 11+ GET endpoints in `api.routes.ts` (`GET /profile`, `/platforms`, `/stats`, `/stats/history`, `/problems`, `/problems/atcoder-categories`, `/activity`, `/goals`, `/contests`, `/analytics`, `/sync-logs`) and 10 GET endpoints in `domain.routes.ts` (`GET /users`, `/users/profile`, `/streaks`, `/progress`, `/leetcode`, `/codechef`, `/gfg`, `/codeforces`, `/atcoder`, `/github`) lack `requireAuth`, returning `200 OK` to anonymous callers (verified in isolated probe).
2. **P0 — Unhandled Promise Rejection in Background Sync (`SyncJobService.updatePlatformStatus`)**:
   - `backend/src/services/syncJob.service.ts:359` throws `Error: Cannot use a pool after calling end on the pool` when background `processSyncJob` runs after `postgresAdapter.disconnect()` (reproduced in `npm test` via `tests/single_backend_architecture.test.ts`, causing `vitest` to exit with code `1`).
3. **P1 — Raw Internal Error Messages Leaked in 500 Responses**:
   - `portal.routes.ts` (e.g., lines 66, 150, etc.) and `leaderboard.routes.ts` (lines 51, 61, 80, etc.) catch errors and return `res.status(500).json({ success: false, error: err.message })` directly, bypassing `errorHandler` and leaking internal DB/SQL error messages in production.
4. **P1 — `verifyGatewayOrigin` Middleware Active in `app.ts:138`**:
   - If `GATEWAY_ORIGIN_SECRET` is set, direct Vercel -> InstaBox requests are rejected with `403 ORIGIN_SIGNATURE_REQUIRED`.
5. **P2 — `trustedOrigins` & `allowedOrigins` Always Include `localhost` in Production**:
   - `backend/src/app.ts:53-56` and `backend/src/auth/auth.ts:51-54` unconditionally include `http://localhost:5173`, `http://localhost:3000`, `http://127.0.0.1:5173`, `http://127.0.0.1:3000` even when `NODE_ENV=production`.
6. **P2 — `app.ts:24-26` Still Initializes `sqliteAdapter.connect()`**:
   - Legacy SQLite initialization remains in `createApp()` and `/health/ready`, `/health/database`.
7. **P3 — `backend/src` Contains 304 `: any` / `as any` Usages and 31 `console.log()` Calls**.
