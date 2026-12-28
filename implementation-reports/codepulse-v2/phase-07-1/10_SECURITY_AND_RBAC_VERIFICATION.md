# Phase 7.1 — Security & RBAC Verification

## 1. Verified Controls
- **Account & Institution Suspension**: `requireAuth` enforces `assertUserNotSuspended()` (`403 ACCOUNT_SUSPENDED`), and `POST /api/admin/users/:id/suspend` revokes active sessions. Suspended institutions are blocked across Student Campus and Professor Portal endpoints while preserving personal coding history.
- **Role & Admin Protection**: Last-Super-Admin demotion/suspension and last-Institution-Admin removal are rejected; non-Super-Admin requests to `/api/admin/*` return `403`.
- **CSV Export Safety**: `escapeCsvCell` neutralizes formula injection (`=`, `+`, `-`, `@`).
- **Protected Policy Keys**: `ENABLE_AUTO_SYNC`, `SYNC_COOLDOWN_HOURS`, `MAX_USER_SYNCS_PER_DAY`, `REQUIRE_AUTH`, and `ENABLE_AUDIT_LOG` cannot be modified via `/api/admin/configuration`.

## 2. Explicit Release Security Blocker (Stage 7.1.13)
- **Super Admin MFA / TOTP Enforcement**: Not implemented in `backend/src/auth/auth.ts` or the frontend (`twoFactor` plugin not enabled). Per Stage 7.1.13, this is explicitly classified as a **Release Security Blocker** and is not silently waived.
