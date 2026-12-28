# Phase 7.2 — MFA Enrollment & Login Flow

- **Enrollment (`backend/src/routes/mfa.routes.ts`, `frontend/src/components/admin/SuperAdminMfaGate.tsx`)**:
  1. Super Admin authenticates and is restricted to `SuperAdminMfaGate`.
  2. Confirms current password -> `POST /api/admin/mfa/enroll/start` -> receives `totpURI` + `backupCodes` (local QR rendered via `qrcode`, manual key displayed).
  3. Enters 6-digit TOTP -> `POST /api/admin/mfa/enroll/verify` -> activates `twoFactorEnabled`, forwards rotated session cookie, marks `session_mfa_assurance` verified, displays recovery codes once, and logs `ADMIN_MFA_ENROLLED`.
- **Returning Login (`frontend/src/components/auth/SignInForm.tsx`)**:
  - `signIn.email` returns `twoFactorRedirect: true` -> prompts for TOTP or single-use backup code -> `verifyTotp` / `verifyBackupCode` creates verified session and records `session_mfa_assurance`.
