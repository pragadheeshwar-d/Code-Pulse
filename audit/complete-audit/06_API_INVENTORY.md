# 06 — API Inventory

## 1. Health & System Endpoints (`backend/src/app.ts`)

| Method | Endpoint | Auth | Rate Limit | Purpose |
|---|---|---|---|---|
| `GET` | `/health`, `/api/health` | Public | `generalLimiter` on `/api/` | Service status, `dbMode`, `deploymentMode` |
| `GET` | `/health/live` | Public | None | Liveness probe |
| `GET` | `/health/ready` | Public | None | Readiness probe (DB `SELECT 1` + `verifyRequiredSchema()` + draining check) |
| `GET` | `/health/database` | Public | None | DB connectivity check |
| `GET` | `/health/cache` | Public | None | `readCache.getHealth()` |
| `GET` | `/api/admin/metrics` | `requireAuth` + `requireRole('super_admin')` | `metricsLimiter` (30/min) | Runtime metrics |

## 2. Authentication Endpoints (`backend/src/routes/auth.routes.ts` & Better Auth)

| Method | Endpoint | Auth | Validation | Rate Limit |
|---|---|---|---|---|
| `ALL` | `/api/auth/*` | Better Auth | Better Auth internal | `authLimiter` on sign-in/up/reset/verify |
| `POST` | `/api/auth/register` | Public | `RegisterSchema` (Zod) | `authLimiter` (30/15m) |
| `POST` | `/api/auth/login` | Public | `LoginSchema` (Zod) | `authLimiter` (30/15m) |
| `GET` | `/api/auth/me` | `requireAuth` | Session/Bearer | `generalLimiter` |
| `POST` | `/api/auth/logout` | Public | None | `generalLimiter` |

## 3. Core API & Domain Endpoints (`api.routes.ts`, `domain.routes.ts`, `leaderboard.routes.ts`, `settings.routes.ts`)

| Method | Endpoint | Auth Middleware | Issue |
|---|---|---|---|
| `GET` | `/api/profile`, `/api/platforms`, `/api/stats`, `/api/stats/history`, `/api/problems`, `/api/problems/atcoder-categories`, `/api/activity`, `/api/goals`, `/api/contests`, `/api/analytics`, `/api/sync-logs` | `resolveAuth` ONLY | **P0**: Falls back to `user_default` when unauthenticated |
| `GET` | `/api/users`, `/api/users/profile`, `/api/streaks`, `/api/progress`, `/api/leetcode`, `/api/codechef`, `/api/gfg`, `/api/codeforces`, `/api/atcoder`, `/api/github` | `resolveAuth` ONLY | **P0**: Falls back to `user_default` when unauthenticated |
| `GET` | `/api/public/profile/:handle` | `resolveAuth` (optional) | Public profile (checks `is_public`) |
| `PATCH` | `/api/profile` | `requireAuth` | Profile update |
| `POST` / `DELETE` | `/api/platforms/connect`, `/api/platforms/:platform`, `/api/github/connect`, `/api/github` | `requireAuth` | Platform account management |
| `POST` / `GET` | `/api/profiles/verification/*`, `/api/platforms/verification/*`, `/api/platforms/atcoder/*` | `requireAuth` | `verificationLimiter` (45/15m) |
| `POST` / `GET` | `/api/sync`, `/api/sync/:jobId`, `/api/sync/:platform` | `requireAuth` | Async sync job enqueue & polling |
| `POST` / `DELETE` | `/api/goals`, `/api/goals/:id` | `requireAuth` | Goal CRUD |
| `GET` | `/api/leaderboard/overview`, `/global`, `/monthly`, `/streaks`, `/problems`, `/contests`, `/improved`, `/developer/:username`, `/history/:username` | `resolveAuth` | Public/viewer-scoped rankings (Zod `querySchema`) |
| `GET` | `/api/leaderboard/friends`, `/me` | `requireAuth` | Authenticated rankings |
| `GET/PATCH/POST/DELETE` | `/api/settings/*` | `requireAuth` | 9-section settings, privacy, security, deletion |

## 4. Portal RBAC Endpoints (`backend/src/routes/portal.routes.ts`)

- **Super Admin (`/api/admin/institutions*`)**: `requireAuth` + `requireRole('super_admin')`
- **Professor / Institution Admin (`/api/professor/*`, `/api/practice/catalog/sync`)**: `requireAuth` + `requireRole('professor', 'admin', 'super_admin')` + `resolveAuthorizedInstitution()`
- **Student Campus & Assignments (`/api/enrollment/*`, `/api/campus/*`, `/api/assignments*`)**: `requireAuth`
