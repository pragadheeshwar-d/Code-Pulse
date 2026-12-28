# Phase 7 Stage 7.1 — Preflight Verification Report

## 1. Release Candidate Identity
- **Git Branch**: `main`
- **Base Commit**: `300dbf05495c36ef251226aafabb09ac4bf82763` (`300dbf0`)
- **Working Tree Status**: `279` modified/untracked local paths (all Phase 1–6 changes preserved; zero uncommitted `.env` or private keys tracked).
- **Lockfiles Present**: `package-lock.json`, `backend/package-lock.json`, `frontend/package-lock.json`, `services/atcoder-verifier/package-lock.json`.
- **Canonical Build & Start Commands**:
  - Backend: `cd backend && npm run build` (`tsc`), start: `node dist/server.js`
  - Frontend: `cd frontend && npm run build` (`tsc && vite build`), output: `dist/`
  - AtCoder Verifier: `cd services/atcoder-verifier && npm run build`
- **Latest Migration**: `012_performance_indexes` (migrations `001`–`012`).

## 2. Final Architecture Confirmation
- **Target Topology**: `Vercel Frontend` → `Single InstaBox Backend` → `Neon PostgreSQL`.
- **Retired Infrastructure**: `gateway-worker/`, `services/failover-controller/`, and `services/failover-proxy/` have zero active runtime, build, or CI/CD references.

## 3. Dependency Audit & CI/CD Status
- **Online `npm audit --omit=dev --audit-level=high`**: **BLOCKED** in offline sandbox across `backend`, `frontend`, and `services/atcoder-verifier` (`403 Forbidden - POST https://registry.npmjs.org/-/npm/v1/security/audits/quick` / `not allowed by policy`). Enforced in `.github/workflows/security.yml` for CI execution.
- **CI/CD Workflows**:
  - `.github/workflows/ci.yml`: Least-privilege `permissions: contents: read`, strict `npm ci`, builds & tests for backend, frontend, and AtCoder verifier.
  - `.github/workflows/security.yml`: `npm audit --omit=dev --audit-level=high` + secret scan.
  - `.github/workflows/deploy.yml`: Manual `workflow_dispatch` (`confirm_release == 'DEPLOY'`), `verify-release` gate, `environment: production` before `BACKEND_DEPLOY_WEBHOOK`. *(Note: GitHub `production` environment reviewer protection must be confirmed in GitHub repository Settings by the operator; YAML alone does not prove reviewer rules are enabled.)*

## 4. Redacted Production Environment Matrix (Stage 7.2)
| Variable | Target | Value / Placeholder |
|---|---|---|
| `NODE_ENV` | InstaBox | `production` |
| `PORT` | InstaBox | `5000` (or platform-assigned) |
| `DB_DIALECT` | InstaBox | `postgres` |
| `DATABASE_URL` | InstaBox | `postgresql://<USER>:<ROTATED_PASS>@<NEON_HOST>/<DB>?sslmode=require` |
| `BETTER_AUTH_SECRET` | InstaBox | `<ROTATED_32+_CHAR_SECRET>` |
| `JWT_SECRET` | InstaBox | `<ROTATED_32+_CHAR_SECRET>` |
| `BETTER_AUTH_URL` | InstaBox | `https://<actual-instabox-backend-origin>` |
| `FRONTEND_URL` / `CORS_ORIGIN` | InstaBox | `https://<actual-vercel-frontend-origin>` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | InstaBox | `<OPERATOR_GOOGLE_OAUTH_CREDENTIALS>` |
| `BREVO_API_KEY` | InstaBox | `<ROTATED_BREVO_API_KEY>` |
| `ENABLE_AUTO_SYNC` | InstaBox | `false` |
| `SYNC_MAX_CONCURRENT_JOBS` / `PLATFORMS` / `PENDING` | InstaBox | `3` / `2` / `50` |
| `PG_POOL_MAX` / `RATE_LIMIT_MAX` | InstaBox | `10` / `600` |
| `VITE_API_BASE_URL` | Vercel | `https://<actual-instabox-backend-origin>` |

## 5. Pending Operator Authorizations Required Before Stage 7.2–7.6
1. **Credential Rotation (Stage 7.2)**: Confirm rotation of `BETTER_AUTH_SECRET`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, `BREVO_API_KEY`, and Neon DB password (if previously shared), plus Google OAuth callback URI `https://<instabox-backend-origin>/api/auth/callback/google`.
2. **Production Neon Inspection & Backup (Stage 7.3)**: Explicit authorization to connect read-only to production Neon to inspect `schema_migrations` / table counts and take a `pg_dump` backup.
3. **Database Migrations & Deployments (Stages 7.4–7.6)**: Explicit authorization before running any pending migrations, deploying to InstaBox, or deploying to Vercel.
