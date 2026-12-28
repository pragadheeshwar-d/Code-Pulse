# Phase 6 Release Candidate Checklist

- **Base Commit**: `300dbf0`
- **Architecture**: `Vercel Frontend → Single InstaBox Backend → Neon PostgreSQL`
- **Latest Database Migration**: `012_performance_indexes` (migrations `001`–`012` verified)
- **Builds**:
  - Backend `tsc -p backend/tsconfig.json`: **PASS**
  - Frontend `tsc --noEmit` + `vite build`: **PASS** (2,322 modules, `index-DrSRgoUi.js` 268.33 kB / 70.57 kB gzip)
  - AtCoder Verifier `tsc`: **PASS**
- **Tests**:
  - Backend Regression (Run #1 & Run #2): **30/30 files, 147/147 tests PASS twice** (Run #2 in 53.93s)
  - AtCoder Verifier: **4/4 files, 16/16 tests PASS** (1.01s)
  - Desktop & Mobile Browser E2E: **PASS** (verified in Phase 4)
  - Isolated Backup & Restore: **PASS** (`7,497,938` byte archive restored cleanly)
- **Repository Safety**:
  - Zero `.env` or private key files tracked in Git.
  - Zero leaked background `postgres`, `vite`, or `server.js` processes.
  - No production Neon connections, migrations, or deployments executed.
- **Operator Actions Before Production Release**:
  1. Rotate `BETTER_AUTH_SECRET`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, and `BREVO_API_KEY` from local `.env` values.
  2. Configure GitHub `production` environment reviewers/approvers and secrets (`VITE_API_BASE_URL`, `BACKEND_DEPLOY_WEBHOOK`).
  3. Configure Google OAuth redirect URI `https://<instabox-backend-origin>/api/auth/callback/google` for live Google sign-in.
  4. Run `npm audit --omit=dev --audit-level=high` in CI with npm registry access.
