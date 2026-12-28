# 06 — Password and Session Security (`F-009`, `F-011`, `F-016`)

- **Password Policy (`F-009`)**:
  - Enforced **15–64 character** password length across:
    - `backend/src/auth/auth.ts` (`minPasswordLength: 15, maxPasswordLength: 64`)
    - `backend/src/routes/auth.routes.ts` (`RegisterSchema`)
    - `frontend/src/components/auth/SignUpForm.tsx` & `ResetPasswordForm.tsx`
  - Updated 15 backend test files that previously registered with 12-char test passwords to use 15+ char test passwords.
- **Production Origins (`F-011`)**:
  - Gated `http://localhost:*` and `http://127.0.0.1:*` out of `allowedOrigins` (`backend/src/app.ts`) and `trustedOrigins` (`backend/src/auth/auth.ts`) when `NODE_ENV === 'production'`.
- **API CSP (`F-016`)**:
  - Enabled strict `contentSecurityPolicy` (`defaultSrc: ["'none'"], frameAncestors: ["'none'"]`) in `backend/src/app.ts` when `isProduction && process.env.SERVE_FRONTEND !== 'true'`.
