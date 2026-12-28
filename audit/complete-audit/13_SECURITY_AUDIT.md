# 13 — Security Audit (OWASP Top 10 & API Security Top 10)

## 1. Verified Security Controls

| Control | Verification Method | Result |
|---|---|---|
| **SSRF Protection** | `tests/phase6_ssrf_and_cache.test.ts` + inspection of `base.collector.ts` | **PASS** — Host allowlist, HTTPS/443 only, credential block, 4-hop manual redirect validation |
| **Metrics Rate Limiting** | `app.ts:127-135, 255` + `tests/phase5_security_hardening.test.ts` | **PASS** — `requireAuth` + `requireRole('super_admin')` + 30 req/min limiter |
| **Oversized JSON Rejection** | Isolated probe `POST /api/goals` (1.2 MB) + `app.ts:169` (`limit: '1mb'`) | **PASS** — `413 PayloadTooLargeError` |
| **Tampered Auth Token Rejection** | Isolated probe `GET /api/auth/me` with invalid Bearer JWT | **PASS** — `401 UNAUTHENTICATED` |
| **Vercel Security Headers** | `vercel.json` & `frontend/vercel.json` inspection | **PASS** — `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` |
| **Institution-Scoped RBAC** | Isolated probe + `portal_rbac.test.ts` + `resolveAuthorizedInstitution()` | **PASS** — `403 FORBIDDEN` for student on admin/professor routes |
| **SQL Injection** | Parameterized `$1..$n` (`pg`) and `?` (`better-sqlite3`) queries | **PASS** (Static review; `toPgSql` in `settings.routes.ts` converts `?` safely when no literal `?` in SQL) |

## 2. Confirmed Security Vulnerabilities

1. **P0 — Broken Access Control (OWASP API1/API2): Unauthenticated `user_default` Fallback**:
   - `api.routes.ts:26` and `domain.routes.ts:14` use `resolveAuth` which assigns `DEFAULT_USER_ID = 'user_default'` to anonymous requests. Verified `200 OK` on `/api/users`, `/api/profile`, `/api/stats`.
2. **P1 — High-Severity Dependency Vulnerability (`better-auth@^1.7.7`)**:
   - `npm audit` reports High severity vulnerability in `better-auth` across both `backend` and `frontend`.
3. **P1 — Legacy `/api/auth/login` Bypasses Email Verification**:
   - `auth.routes.ts:125-171` issues JWTs without verifying `emailVerified`.
4. **P1 — Weak Minimum Password Length (`6` chars)**:
   - `auth.ts:68` and `auth.routes.ts:17` permit 6-character passwords.
5. **P1 — Information Disclosure in 500 Responses (`portal.routes.ts`, `leaderboard.routes.ts`)**:
   - Raw `err.message` returned directly to clients instead of delegating to `errorHandler`.
6. **P2 — Disabled Backend CSP (`helmet({ contentSecurityPolicy: false })`) & Unconditional `localhost` in Production CORS/TrustedOrigins**:
   - `app.ts:26, 53-56` and `auth.ts:51-54`.
7. **P2 — Sensitive Operational File in Repo Root (`Server SSH.txt`)**:
   - Untracked `Server SSH.txt` present in workspace root (not committed, but risky if accidentally staged).
