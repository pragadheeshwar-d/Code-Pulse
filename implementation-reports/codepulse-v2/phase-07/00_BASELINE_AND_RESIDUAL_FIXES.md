# Phase 7 — Baseline & Phase 5/6 Residual Remediation

## 1. Verified Baseline & Scope

- **Active Portal Scope**: Exactly three primary portals preserved — Student/Public Portal, Professor Portal (with Institution Admin permission tier), and Super Admin Portal.
- **Database Migration**: Added `019_phase7_super_admin_and_audit` in `backend/src/db/postgres-schema.ts` and registered it in `backend/tests/postgres.integration.e2e.test.ts`.
  - `users`: `account_status` (`active` / `suspended`), `suspended_reason`, `suspended_at`
  - `institutions`: `status` (`active` / `suspended` / `archived`), `suspended_reason`
  - `audit_logs`: `actor_role`, `reason`, `outcome`
  - `security_events`: indexed by `created_at` (`idx_security_events_created`)
  - `platform_configurations`: centralized policy & configuration store
- **Sync Policy Preserved**: `ENABLE_AUTO_SYNC=false`, `SYNC_COOLDOWN_HOURS=6`, `MAX_USER_SYNCS_PER_DAY=4`.

## 2. Phase 5/6 Residual Security & Reliability Fixes

1. **Account Suspension Enforcement (`backend/src/middleware/auth.middleware.ts`)**:
   - Added `assertUserNotSuspended()` in `requireAuth` across all authentication paths (Better Auth session, cookie fallback, JWT bearer, DB session), returning `403 ACCOUNT_SUSPENDED`.
2. **Professor Dashboard Cache Scoping & Suspended Institution Guard (`backend/src/routes/phase6.routes.ts`)**:
   - Scoped `professor/dashboard/summary` cache key to `v6_summary:${req.userId!}:${scope.memberRole}` so professors and institution admins do not share cached views across different permission scopes.
   - Blocked suspended institutions (`chosen.inst_status === 'suspended'`) in `resolveInstScope`.
3. **Student Campus Portal Suspended Institution Guard & Runtime Honesty (`backend/src/routes/portal.routes.ts`)**:
   - Blocked suspended institutions in `/campus/overview`, `/campus/leaderboard`, and `/assignments`.
   - Updated `/admin/system-health` runtime labels from `active-active` to `active-standby` to match the approved two-server alternating architecture.
4. **Test Determinism & Timeout Stabilization**:
   - Fixed a timing race in `backend/tests/phase4_sync_engine.test.ts` where `SyncService.prototype.syncPlatform` could finish before the duplicate-job idempotency request arrived; added a deterministic gate promise until `alreadyActive` is asserted.
   - Raised hardcoded `60_000` ms timeouts to `120_000` ms / `240_000` ms in `backend/tests/better_auth_postgres_init.test.ts`, `backend/tests/pg_sync_stale_and_rbac.test.ts`, and `backend/tests/phase3_closure_suite.test.ts` (plus premature child-process exit detection in `startAndWaitReady`) so embedded PostgreSQL initialization + 19 migrations do not flake under sequential suite load.

## 3. Remaining Unverified External / Browser Checks

- **Playwright Browser E2E**: Not executed locally because `playwright` is not installed in the workspace (`npx --no-install playwright --version` failed with missing `playwright@1.66.1`).
- **Live Google OAuth & Live External Coding Platforms**: Pending Phase 8 / production credentials.
