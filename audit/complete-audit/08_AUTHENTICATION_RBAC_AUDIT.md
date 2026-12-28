# 08 — Authentication and RBAC Audit

## 1. Better Auth & Session Architecture (`backend/src/auth/auth.ts`, `backend/src/middleware/auth.middleware.ts`)

- **Auth Provider**: Better Auth `1.7.7` with `bearer()` plugin, PostgreSQL pool (`postgresAdapter.getPool()`), `emailAndPassword` (`requireEmailVerification: true`), and Google OAuth (`socialProviders.google` when `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` are set).
- **Cookie Security**: `useSecureCookies: isProduction`, `sameSite: isProduction ? 'none' : 'lax'`, `secure: isProduction`, `httpOnly: true`.
- **Fallback Legacy Auth**: `POST /api/auth/register` and `POST /api/auth/login` in `auth.routes.ts` issue 7-day HS256 JWTs signed with `JWT_SECRET` using `bcryptjs` (cost factor 10). `auth.middleware.ts` accepts Better Auth session cookies, Bearer Better Auth session tokens, or legacy JWTs.

## 2. Verified Auth & RBAC Controls (Isolated Probe & Vitest)

- Tampered JWT on `GET /api/auth/me` -> **`401 UNAUTHENTICATED`** (verified).
- Student calling `GET /api/admin/institutions` -> **`403 FORBIDDEN`** (verified).
- Student calling `GET /api/professor/overview` -> **`403 FORBIDDEN`** (verified).
- `tests/portal_rbac.test.ts`, `tests/better_auth_postgres_init.test.ts`, `tests/phase3_closure_suite.test.ts`, `tests/auth.system.test.ts` all passed in backend Vitest run.

## 3. Authentication & RBAC Findings

1. **P0 — `resolveAuth` Default-User Fallback Exposes Unauthenticated Routes**:
   - Any route using `resolveAuth` without `requireAuth` receives `req.userId = 'user_default'`, allowing unauthenticated access to `/api/users`, `/api/profile`, `/api/stats`, `/api/platforms`, `/api/goals`, `/api/analytics`, etc.
2. **P1 — Weak Minimum Password Length (`minPasswordLength: 6`)**:
   - Both Better Auth (`auth.ts:68`) and `RegisterSchema` (`auth.routes.ts:17`) allow 6-character passwords, below OWASP ASVS minimum (8–12 characters).
3. **P1 — Legacy `/api/auth/login` Bypasses Email Verification**:
   - Better Auth enforces `requireEmailVerification: true`, but `POST /api/auth/login` (`auth.routes.ts:125-171`) checks `users.password_hash` and issues a JWT without checking `emailVerified`!
4. **P2 — `trustedOrigins` Includes `localhost` in Production**:
   - `auth.ts:51-54` unconditionally adds `http://localhost:5173`, `http://localhost:3000`, `http://127.0.0.1:5173`, `http://127.0.0.1:3000` to Better Auth `trustedOrigins` even when `NODE_ENV=production`.
5. **P2 — `better-auth@^1.7.7` High-Severity Vulnerability**:
   - Flagged by `npm audit` (phone number claim before verification).
