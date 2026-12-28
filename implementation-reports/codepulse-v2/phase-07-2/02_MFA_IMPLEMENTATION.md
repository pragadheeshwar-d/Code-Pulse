# Phase 7.2 — Super Admin MFA Implementation

- **Policy Enforced (`backend/src/middleware/auth.middleware.ts`)**:
  - `super_admin`: mandatory MFA (`MFA_ENROLLMENT_REQUIRED` if `!twoFactorEnabled`, `MFA_VERIFICATION_REQUIRED` if current session lacks `mfa_verified_at` in `session_mfa_assurance`).
  - `student`, `professor`, `admin`: existing authentication policy preserved.
- **Bypass Prevention**:
  - Legacy JWTs (`req.session` undefined) and pre-enforcement / OAuth sessions without `mfa_verified_at` are rejected with `403 MFA_VERIFICATION_REQUIRED` on all Super Admin routes.
  - Rate limiting (`authLimiter`) applied to `/api/auth/two-factor`, `/api/admin/mfa/enroll`, `/api/admin/mfa/verify`, and `/api/admin/mfa/reauth` in `backend/src/app.ts`.
