# Phase 3 Complete Requirements & Institutional Authorization Matrix

## 1. Phase 3 Requirements Matrix

| Requirement | Status | Evidence |
|---|---|---|
| Single-Backend Architecture (`Vercel → InstaBox → Neon`) | **PASS** | `single_backend_architecture.test.ts` (3/3), `FINAL_SINGLE_BACKEND_ARCHITECTURE.md` |
| Better Auth PostgreSQL Initialization (`001`–`011`) | **PASS** | `better_auth_postgres_init.test.ts` (4/4), `server.ts`, `postgres.adapter.ts` |
| Registration Hang Resolution & Error Handling | **PASS** | `better_auth_postgres_init.test.ts`, Browser E2E (`200 OK`), `app.ts`, `brevo.ts` |
| SQLite `users.role` Schema Repair | **PASS** | `schema.ts`, `security.penetration.test.ts` (13/13) |
| Regression Test Inventory Reconciliation | **PASS** | `REGRESSION_TEST_INVENTORY_RECONCILIATION.md` (28 active / 12 retired) |
| 6-Platform Sync Parity (PG & SQLite) | **PASS** | `phase3_closure_suite.test.ts` Test 1 (`sync.service.ts` PG parity fixes) |
| Stale-Job Persistence Protection | **PASS** | `pg_sync_stale_and_rbac.test.ts` Test 2, `phase3_closure_suite.test.ts` Test 2, `syncJob.service.ts` (`worker_node_id` check) |
| Institutional Authorization & Revocation Race | **PASS** | `portal.routes.ts` (`resolveAuthorizedInstitution`), `pg_sync_stale_and_rbac.test.ts` Test 3, `phase3_closure_suite.test.ts` Test 3 |
| Desktop & Mobile Browser E2E | **PASS** | Browser subagent (`1280x800` & `390x844`, 0 console/CORS/500 errors) |
| Single-Backend Process Restart Recovery | **PASS** | `phase3_closure_suite.test.ts` Test 5 (`node dist/server.js` `SIGTERM` + restart) |
| Production Cross-Site Auth & CORS | **PASS** | `phase3_closure_suite.test.ts` Test 4 (`NODE_ENV=production` CORS), `auth.ts` (`SameSite=None; Secure`) |
| Google OAuth Protocol | **PARTIAL (Operator Exception)** | Invalid state/callback rejected locally; live Google round-trip awaits operator OAuth credentials |
| Cloudflare / Multi-Server / Failover | **NOT APPLICABLE** | Permanently cancelled |

---

## 2. Institutional Endpoint Authorization Matrix (`backend/src/routes/portal.routes.ts`)

| Endpoint | Method | Required Role | Membership / Ownership Scope | Unauthorized Result |
|---|---|---|---|---|
| `/api/admin/institutions` | `GET`, `POST` | `super_admin` | Global platform admin | `403` for `student`/`professor`/`admin` |
| `/api/admin/institutions/:id` | `GET`, `PATCH` | `super_admin` | Global platform admin | `403` for non-`super_admin` |
| `/api/admin/users`, `/api/admin/users/:id/role` | `GET`, `PATCH` | `super_admin` | Global platform admin | `403` for non-`super_admin` |
| `/api/admin/audit-logs`, `/api/admin/system-health` | `GET` | `super_admin` | Global platform admin | `403` for non-`super_admin` |
| `/api/professor/overview` | `GET` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` (active `institution_members`) | `403` cross-institution / revoked |
| `/api/professor/students` | `GET` | `professor`, `admin`, `super_admin` | Active `institution_members` scoped | `403` cross-institution |
| `/api/professor/students/:studentId` | `GET` | `professor`, `admin`, `super_admin` | Student must belong to caller's active institution | `403` cross-institution |
| `/api/professor/analytics` | `GET` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
| `/api/professor/leaderboard` | `GET` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
| `/api/professor/reports` | `GET` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
| `/api/professor/invites`, `/api/professor/students/invite` | `GET`, `POST` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
| `/api/professor/join-requests` | `GET` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
| `/api/professor/join-requests/:requestId/review` | `POST` | `professor`, `admin`, `super_admin` | Transactional `resolveAuthorizedInstitution` (`FOR UPDATE` + active membership) | `403` after concurrent revocation |
| `/api/professor/students/:studentId/transfer` | `POST` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` + `institution_id` match | `403` / `404` cross-institution |
| `/api/professor/csv/jobs`, `/api/professor/csv/confirm` | `GET`, `POST` | `professor`, `admin`, `super_admin` | `resolveAuthorizedInstitution` scoped | `403` cross-institution |
