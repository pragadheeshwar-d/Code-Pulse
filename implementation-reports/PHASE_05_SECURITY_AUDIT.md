# Phase 5 Application & API Security Audit

## 1. Threat Model & Trust Boundaries
- **Public Frontend (Vercel)**: Serves static React/Vite assets (`frontend/dist`), holds no backend secrets, communicates directly over HTTPS with the single InstaBox backend via `VITE_API_BASE_URL`.
- **Single InstaBox Backend (Express / Node.js)**: Enforces Helmet headers, strict credentialed CORS allowlist (no wildcard credentialed CORS), IP/user rate limits, Better Auth session & JWT verification, Zod input validation, and RBAC (`student`, `professor`, `admin`, `super_admin`).
- **Neon PostgreSQL**: Stores user identities, Better Auth sessions/accounts, platform stats, sync jobs/leases, and institutional records behind TLS (`sslmode=require`) and parameterized queries (`$1..$n`).
- **External Coding Platforms**: Outbound HTTPS requests from `BaseCollector` to LeetCode, Codeforces, CodeChef, GeeksforGeeks, AtCoder, and GitHub.
- **CI/CD & Webhooks**: GitHub Actions (`ci.yml`, `deploy.yml`, `security.yml`) with `permissions: contents: read` and `environment: production` manual approval gate protecting `BACKEND_DEPLOY_WEBHOOK`.

## 2. Hardening Implemented in Phase 5
1. **SSRF Defense-in-Depth (`backend/src/collectors/base.collector.ts`)**:
   - Added `assertSafeCollectorUrl()` enforcing HTTPS-only and an explicit allowlist of approved platform hostnames (`ALLOWED_COLLECTOR_HOSTS`) in non-test environments (`127.0.0.1`/`localhost` permitted only under `NODE_ENV=test` or `VITEST=true`).
   - Verified in `phase5_security_hardening.test.ts`: `http://169.254.169.254/latest/meta-data/`, `https://127.0.0.1:5050/api/admin/metrics`, and `https://internal.corp.local/secret` are blocked in production mode.
2. **Runtime Metrics Protection (`backend/src/app.ts`)**:
   - Added dedicated `metricsLimiter` (`30 req / min`) on `GET /api/admin/metrics` alongside `requireAuth` and `requireRole('super_admin')`.
   - Verified in `phase5_security_hardening.test.ts`: unauthenticated -> `401`, `student`/`professor`/`admin` -> `403`, `super_admin` -> `200`, and zero secrets (`DATABASE_URL`, `JWT_SECRET`, `BETTER_AUTH_SECRET`) exposed.
3. **Vercel Production Security Headers (`vercel.json`, `frontend/vercel.json`)**:
   - Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
4. **Input, Body Size & Error Sanitization**:
   - `express.json({ limit: '1mb' })` rejects oversized payloads (`1.2 MB` -> `HTTP 413` verified).
   - `errorHandler` in `backend/src/middleware/error.middleware.ts` suppresses stack traces and internal `500` error details when `NODE_ENV=production`.
   - `GET /api/problems` `limit` bounded to `[1, 200]`; institutional endpoints in `portal.routes.ts` enforce bounded pagination (`max 50/100`).
