# Phase 5 CI/CD Verification Report

## 1. Workflow Hardening Summary
All obsolete Cloudflare, Wrangler, and multi-server deployment steps remain removed. Updated all three GitHub Actions workflows with `permissions: contents: read`:
- **`.github/workflows/ci.yml`**:
  - Enforces strict `npm ci` across root, `backend`, `frontend`, and `services/atcoder-verifier`.
  - Runs `backend` TypeScript build (`npm run build`), `frontend` TypeScript check (`npx tsc --noEmit`) + Vite production build (`npm run build`), `services/atcoder-verifier` build + tests, and complete `backend` Vitest regression suite (`ENABLE_AUTO_SYNC=false`, isolated `embedded-postgres`).
- **`.github/workflows/deploy.yml`**:
  - Removed automatic production deployment on `push` to `main`/`master`.
  - Requires manual `workflow_dispatch` with `confirm_release == 'DEPLOY'`, passes `verify-release` (backend build + tests, frontend typecheck + build), and targets `environment: production` for GitHub Environment approval gating before invoking `BACKEND_DEPLOY_WEBHOOK` (`curl -fsS -X POST`).
- **`.github/workflows/security.yml`**:
  - Runs `npm audit --omit=dev --audit-level=high` (failing on high/critical production vulnerabilities) across `backend`, `frontend`, and `services/atcoder-verifier`, plus expanded regex secret scanning.

## 2. Deployment Targets Prepared (Not Deployed)
- **Vercel Frontend**: Root `frontend/`, build `npm run build`, output `dist/`, SPA rewrites + security headers in `frontend/vercel.json`, public API origin via `VITE_API_BASE_URL` only.
- **Single InstaBox Backend**: Node.js 22.x, build `npm run build`, start `node dist/server.js`, readiness probe `/health/ready`, graceful `SIGTERM`/`SIGINT` shutdown.

## 3. Local Validation vs Remote CI
- **Locally Verified**: Backend `tsc`, frontend `tsc --noEmit` + `vite build`, AtCoder verifier `tsc` + `vitest` (16/16), and backend Vitest suite (29/29 files, 146/146 tests twice).
- **Remote GitHub Actions**: Not executed remotely in this phase; workflow behavior in GitHub-hosted runners will be confirmed on the next authorized push/PR.
