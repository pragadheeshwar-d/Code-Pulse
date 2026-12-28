# 14 — Authentication and RBAC Architecture

## 1. Unified Auth & Session Design
- **Better Auth (`better-auth`)**: Upgrade from `1.7.7` to patched version (`F-004`). Configure `baseURL` to the **stable API router origin** so Google OAuth callbacks (`/api/auth/callback/google`) work identically regardless of whether Server A or Server B handles the request.
- **Eliminate `user_default` Fallback (`F-001`)**: Remove `DEFAULT_USER_ID` from `resolveAuth`. Unauthenticated requests to user-scoped routes return `401 UNAUTHENTICATED`.
- **Eliminate Email Verification Bypass (`F-008`)**: Enforce `emailVerified` in legacy `/api/auth/login` or deprecate legacy `/login` in favor of Better Auth.
- **Password Policy (`F-009`)**: Raise minimum password length from `6` to `8` (or `10`) characters across both Better Auth and Zod `RegisterSchema`.
- **Production Origins (`F-011`)**: Gate `http://localhost:*` out of `allowedOrigins` and `trustedOrigins` when `NODE_ENV === 'production'`.
- **RBAC Enforcement**: Server-side `requireAuth`, `requireRole(...)`, and `resolveAuthorizedInstitution()`—never trust client-supplied roles or `institutionId`.
