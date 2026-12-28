# 18 — Audit Findings Mapping (Dec 26, 2026 Audit -> CodePulse V2)

Every finding (`F-001`–`F-025`) from the Dec 26, 2026 audit is mapped below. None are silently dropped.

| ID | Original Sev | Revised Sev | Status | Affected Files | Root Cause | Proposed Remediation | Phase |
|---|---|---|---|---|---|---|---|
| `F-001` | P0 | P0 | Confirmed | `auth.middleware.ts`, `api.routes.ts`, `domain.routes.ts` | `resolveAuth` falls back to `user_default` | Remove `user_default` fallback; require `requireAuth` | Phase 1 |
| `F-002` | P0 | P0 | Confirmed | `syncJob.service.ts`, `server.ts` | Unawaited `processSyncJob` on pool disconnect | Track active jobs; drain before `disconnect()` | Phase 1 |
| `F-003` | P0 | **P1 (Revised)** | Confirmed | `deploy.yml`, `ci.yml`, `.env.example`, `app.ts` | Single-backend vs V2 two-server conflict | Re-align to approved Two-Server + Router architecture | Phase 8 / 10 |
| `F-004` | P1 | P1 | Confirmed | `backend/package.json`, `frontend/package.json` | `better-auth@^1.7.7` High CVE | Upgrade `better-auth` to patched version | Phase 1 |
| `F-005` | P1 | P1 | Confirmed | `postgres-schema.ts`, `database/migrations/*.sql` | PG vs SQLite drift; `users` vs `"user"` duality | DB trigger/hook sync + PG authoritative schema | Phase 2 |
| `F-006` | P1 | P1 | Confirmed | `backend/src/app.ts` | `sqliteAdapter.connect()` fallback in `createApp()` | Fail-fast without PG in prod; test-only SQLite | Phase 2 |
| `F-007` | P1 | P1 | Confirmed | `portal.routes.ts`, `leaderboard.routes.ts` | Raw `err.message` returned in 500s | Delegate to sanitized `errorHandler` | Phase 1 |
| `F-008` | P1 | P1 | Confirmed | `backend/src/routes/auth.routes.ts` | Legacy `/login` skips `emailVerified` | Enforce `emailVerified` or retire legacy `/login` | Phase 1 |
| `F-009` | P1 | P1 | Confirmed | `auth.ts`, `auth.routes.ts` | `minPasswordLength: 6` | Raise to 8–10 chars consistently | Phase 1 |
| `F-010` | P1 | P1 | Confirmed | `frontend/src/` | Zero React `ErrorBoundary` components | Add root & portal `ErrorBoundary` | Phase 9 |
| `F-011` | P2 | P2 | Confirmed | `app.ts`, `auth.ts` | `localhost` in prod CORS & `trustedOrigins` | Gate behind `!isProduction` | Phase 1 |
| `F-012` | P2 | P2 | Confirmed | `App.tsx`, `ProfilePage.tsx`, `vite.config.ts` | 569 kB `charts-vendor` + static/dynamic import | Extract `deriveUsernameHandle`; split chunks | Phase 9 |
| `F-013` | P2 | P2 | Confirmed | `leetcode/codechef/gfg.collector.ts` | Missing `fetchWithRetry` | Use `fetchWithRetry` with jitter | Phase 4 |
| `F-014` | P2 | **P3 (Revised)** | Confirmed | `postgres-schema.ts` | Legacy `002` replication tables | Non-destructive cleanup/deprecation | Phase 2 |
| `F-015` | P2 | P2 | Confirmed | `leetcode.collector.ts` | Unbounded `questionMetaCache` Map | Add LRU/TTL bound | Phase 4 |
| `F-016` | P2 | P2 | Confirmed | `backend/src/app.ts` | `helmet({ contentSecurityPolicy: false })` | Enable strict API CSP | Phase 1 |
| `F-017` | P2 | P2 | Confirmed | `settings.test.ts`, `brevo.ts` | Real `api.brevo.com` calls in `NODE_ENV=test` | Stub/disable outbound Brevo in tests | Phase 1 |
| `F-018` | P2 | P2 | Suspected | `postgres.adapter.ts` | `PG_CONNECT_TIMEOUT_MS=5000` tight for Neon | Increase default to `12000` ms | Phase 3 |
| `F-019` | P3 | P3 | Confirmed | `codechef/gfg.collector.ts` | Fragile HTML regex scraping | Defensive parsing + explicit unverified fallback | Phase 4 |
| `F-020` | P3 | P3 | Confirmed | `backend/src/`, `frontend/src/` | 443 `any` usages & 31 `console.log`s | Gradual strict typing & structured logger | Phase 9 |
| `F-021` | P3 | **P2 (Revised)** | Confirmed | `Server SSH.txt`, `foodbridge_paragraphs_dump.txt`, `scratch/` | Sensitive/unclean root files | Remove/ignore outside repo | Phase 1 |
| `F-022` | P3 | P3 | Confirmed | `scripts/audit-backend-writes.mjs` | Spawns `rg` (`ENOENT` on Windows) | Replace with Node `fs` scan | Phase 10 |
| `F-023` | P4 | P4 | Confirmed | `README.md`, `FINAL_PRODUCTION_READINESS_REPORT.md` | Docs out of sync with `013` & V2 | Replaced by `docs/codepulse-v2/` | Phase 10 |
| `F-024` | P4 | P4 | Confirmed | `vercel.json`, `frontend/vercel.json` | Duplicate Vercel config | Consolidate to single authoritative config | Phase 10 |
| `F-025` | P4 | P3 | Confirmed | `gateway-worker/`, `services/memory-node/` | Uninstalled `node_modules` blocked tests | Install & test `gateway-worker` if Option A approved; retire `memory-node` | Phase 8 |
