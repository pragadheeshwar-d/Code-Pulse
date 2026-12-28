# Phase 7 — Super Admin Authentication, RBAC & Safety Guards

## 1. Super Admin API Surface (`backend/src/routes/phase7.routes.ts`)

Mounted under `/api` in `backend/src/app.ts` with Super Admin authorization enforcement:

- **Dashboard & Analytics**: `GET /api/admin/dashboard/summary`, `GET /api/admin/analytics/summary`
- **Institution Lifecycle**: `PATCH /api/admin/institutions/:id/lifecycle` (`active | suspended | archived`), preserving student coding data while blocking institutional portal access when suspended.
- **User & Session Administration**:
  - `POST /api/admin/users/:id/suspend` & `POST /api/admin/users/:id/restore`
  - `POST /api/admin/users/:id/revoke-sessions`
  - `PATCH /api/admin/users/:id/role-safe` (with last-Super-Admin protection)
  - `POST /api/admin/institutions/:id/assign-admin` & `DELETE /api/admin/institutions/:id/admins/:userId` (with last-Institution-Admin protection)
- **Sync Operations & Integrations**:
  - `GET /api/admin/sync/jobs`, `GET /api/admin/sync/policy`
  - `POST /api/admin/sync/jobs/:jobId/recover`, `POST /api/admin/sync/jobs/:jobId/cancel`
  - `GET /api/admin/integrations/status`
- **Infrastructure, Database & Cache**:
  - `GET /api/admin/infrastructure/servers` (`codepulse` live status + `codepulse1` reported honestly as `UNKNOWN` until Phase 8 alternation/control-plane verification)
  - `GET /api/admin/database/metrics` (supports `retentionDryRun`)
  - `GET /api/admin/cache/metrics`, `POST /api/admin/cache/invalidate`
- **Security Events, Audit Logs & Configuration**:
  - `GET /api/admin/security-events`
  - `GET /api/admin/audit-logs/search`, `GET /api/admin/audit-logs/export` (CSV formula-injection safe via `escapeCsvCell`)
  - `GET /api/admin/configuration`, `PATCH /api/admin/configuration` (protects `ENABLE_AUTO_SYNC`, `SYNC_COOLDOWN_HOURS`, `MAX_USER_SYNCS_PER_DAY`)

## 2. Frontend Super Admin Portal

Implemented inside the existing three-portal shell (`frontend/src/App.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/services/api.ts`):

- `frontend/src/pages/admin/AdminDashboardPage.tsx` (`admin-dashboard`)
- `frontend/src/pages/admin/AdminUsersPage.tsx` (`admin-users`)
- `frontend/src/pages/admin/AdminOperationsPage.tsx` (`admin-operations`)
- `frontend/src/pages/admin/AdminSecurityAuditPage.tsx` (`admin-security`)
- `frontend/src/pages/admin/AdminConfigurationPage.tsx` (`admin-config`)

## 3. Verified Security Assertions (`backend/tests/phase7_super_admin.test.ts`)

All `5/5` tests in `backend/tests/phase7_super_admin.test.ts` passed (`exit 0`), verifying:

- Non-Super-Admin RBAC rejection across admin endpoints.
- Suspended user enforcement returning `403 ACCOUNT_SUSPENDED` across authenticated routes.
- Last-Super-Admin demotion/suspension rejection and last-Institution-Admin removal rejection.
- Institution suspension preserving personal student dashboard data while blocking institutional access.
- CSV export formula-escaping and sync policy configuration protection.
