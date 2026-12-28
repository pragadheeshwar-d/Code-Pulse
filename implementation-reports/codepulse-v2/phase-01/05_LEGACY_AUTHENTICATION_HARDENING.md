# 05 — Legacy Authentication Hardening (`F-008`)

- **Root Cause**: `POST /api/auth/login` in `backend/src/routes/auth.routes.ts` verified `users.password_hash` and issued a 7-day JWT without checking `"user"."emailVerified"`.
- **Implemented Remediation**:
  - Added `"user"."emailVerified"` lookup in `POST /api/auth/login` (`backend/src/routes/auth.routes.ts`); unverified accounts now receive `403 { success: false, error: 'Please verify your email before signing in.', code: 'EMAIL_NOT_VERIFIED' }`.
- **Verification**: Tested in `backend/tests/phase1_security_reliability.test.ts`.
