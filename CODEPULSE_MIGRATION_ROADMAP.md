# CodePulse — Migration Roadmap & Stages

## Workflow Gate
**Audit → Plan → [Approval Gate] → Local Implementation → Local Testing → Report → [Deployment Approval Gate] → Deployment**

---

## Estimated Implementation Stages (Post-Approval)

### Stage 1: Database Schema & Migration Tooling (Local)
- Reconcile the 9 missing indexes in `backend/src/db/schema.ts`.
- Build and test `scripts/migrate-d1-to-sqlite.mjs` + backup/restore verification script against synthetic/local SQLite data.

### Stage 2: Backend Parity & Hardening (`backend/`)
- Port the 5 `/platforms/atcoder/*` route aliases to `backend/src/routes/api.routes.ts`.
- Align `backend/src/routes/domain.routes.ts` response fields with `worker/routes/domain.ts` (verify frontend compatibility).
- Port `backfillCompanyMappings()` and any missing `PracticeService` / `CatalogSyncService` improvements from `worker/`.
- Add optional `ATCODER_VERIFIER_URL` HMAC-signed verification support to `backend/src/verification/verification.service.ts`.
- Update `backend/src/auth/auth.ts` for cross-origin production cookies (`sameSite: 'none'`, `secure: true`) and `trustedOrigins`.
- Harden `backend/src/jobs/sync.job.ts` with overlap mutex, per-user/platform timeout, retry/backoff, and structured logging.
- Harden `backend/src/app.ts` & `server.ts` (request timeouts, structured request/error logging, clean `/health` and `/api/health`).
- Update `.env.example` and `backend/.env.example`.

### Stage 3: Frontend Integration (`frontend/`)
- Clean up `frontend/vercel.json` (remove stale hardcoded `instabox.tech` `/api/*` rewrite; retain SPA rewrite).
- Verify `frontend/src/services/api.ts` and `frontend/src/lib/auth-client.ts` handle `VITE_API_BASE_URL`, network errors, and backend downtime gracefully.
- Run `npm run build:frontend` and verify production bundle.

### Stage 4: Local Testing & Documentation
- Run full backend Vitest suite (`backend/tests/`), frontend production build, local server startup, health checks, and DB migration/backup tests.
- Complete remaining required docs:
  - `CODEPULSE_BACKEND_MIGRATION.md`
  - `CODEPULSE_SECURITY_REVIEW.md`
  - `CODEPULSE_DEPLOYMENT_GUIDE.md`
  - `CODEPULSE_ENVIRONMENT_VARIABLES.md`
  - `CODEPULSE_BACKUP_RESTORE_GUIDE.md`
  - `CODEPULSE_TEST_REPORT.md`

### Stage 5: Deployment (Only After Explicit User Approval)
- Verify Instabox.sh VM networking (public IP / ports / hostname / auto-pause).
- Provision Debian Linux environment (Node.js 22 LTS, Nginx, TLS, systemd, firewall, logrotate, cron backups).
- Export D1 data (read-only) and import + validate on Instabox.sh SQLite.
- Configure Vercel (`https://codepulse.vercel.app`) with `VITE_API_BASE_URL` and deploy.
- Update Google OAuth redirect URI and verify end-to-end production flows.

---

## Rollback Strategy
- **Zero-downtime safety:** Existing Cloudflare Worker (`codepulse.praga.workers.dev`) and Cloudflare D1 (`codepulse-db`) remain untouched and live during migration.
- If any issue occurs on Vercel + Instabox.sh after cutover, users can immediately fall back to `codepulse.praga.workers.dev`, and DNS/Vercel env vars can be reverted without any data loss in D1.
