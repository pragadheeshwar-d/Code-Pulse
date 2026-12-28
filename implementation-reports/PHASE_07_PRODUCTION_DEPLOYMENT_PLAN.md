# Phase 7 Production Deployment Plan (Preparation Only)

> **Status**: PREPARATION ONLY — Do NOT execute without explicit operator authorization for Phase 7.

## 1. Target Production Architecture
`Vercel Frontend` → `Single InstaBox Backend (Node.js 22 / Express)` → `Neon PostgreSQL`

## 2. Pre-Deployment Operator Checklist
1. **Production Credential Rotation**:
   - Generate fresh 32+ char secrets for `BETTER_AUTH_SECRET` and `JWT_SECRET` (invalidates any prior dev sessions).
   - Rotate `GOOGLE_CLIENT_SECRET` and `BREVO_API_KEY` if dev values were shared.
   - Verify Neon `DATABASE_URL` uses TLS (`sslmode=require`) and least-privileged credentials.
2. **Google OAuth Configuration**:
   - Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on InstaBox backend.
   - Register authorized redirect URI: `https://<instabox-backend-origin>/api/auth/callback/google`.
   - Register authorized frontend origin: `https://<vercel-frontend-origin>`.
3. **GitHub Actions Environment Gate**:
   - Enable `production` environment protection with required reviewers in GitHub repository settings.
   - Configure repository/environment secrets: `VITE_API_BASE_URL` and `BACKEND_DEPLOY_WEBHOOK`.
4. **Online Dependency Audit**:
   - Confirm `.github/workflows/security.yml` (`npm audit --omit=dev --audit-level=high`) passes in GitHub Actions with npm registry access.

## 3. Database Release & Backup Sequence
1. Confirm target `DATABASE_URL` identity is production Neon (read-only check).
2. Create encrypted pre-deployment backup:
   ```bash
   pg_dump --format=custom --no-owner --no-privileges "$NEON_DIRECT_URL" | gpg --symmetric --cipher-algo AES256 -o codepulse_$(date -u +%Y%m%dT%H%M%SZ).dump.gpg
   ```
3. Inspect `schema_migrations` and confirm pending migrations (`001`–`012`).
4. Obtain explicit operator approval for migration execution.

## 4. Deployment Order
1. **Backend (Single InstaBox Server)**:
   - Trigger `.github/workflows/deploy.yml` (`workflow_dispatch` with `confirm_release=DEPLOY` + `production` approval), or deploy on InstaBox: `cd backend && npm ci && npm run build && node dist/server.js`.
   - Verify `GET https://<instabox-backend-origin>/health/live` -> `200` and `GET https://<instabox-backend-origin>/health/ready` -> `200`.
2. **Frontend (Vercel)**:
   - Deploy `frontend/` with `VITE_API_BASE_URL=https://<instabox-backend-origin>` (no backend secrets in `VITE_*`).
   - Verify security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
3. **Post-Deploy Smoke Tests**:
   - Registration + email verification + login + session persistence on refresh + logout.
   - Manual `POST /api/sync` on one account + verify `GET /api/admin/metrics` (`super_admin` -> `200`, `student` -> `403`, unauth -> `401`).
   - Live Google OAuth sign-in verification.

## 5. Rollback Criteria & Actions
- **Trigger Rollback If**: `/health/ready` fails `200`, unexpected `5xx` rate > 1%, authentication/session fails, or sync corruption occurs.
- **Actions**: `vercel rollback` (frontend), redeploy previous known-good backend commit/tag on InstaBox, and restore `.env` if needed. Never drop production database tables during rollback.
