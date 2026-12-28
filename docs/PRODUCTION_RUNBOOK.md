# CodePulse Production Operations Runbook

## 1. Target Topology
`Vercel Frontend` → `Single InstaBox Backend (Node.js 22 / Express)` → `Neon PostgreSQL`

## 2. Build & Startup Commands
- **Vercel Frontend**:
  - Root Directory: `frontend`
  - Build Command: `npm run build`
  - Output Directory: `dist`
  - Public Env Var: `VITE_API_BASE_URL=https://<instabox-backend-origin>` (never expose backend secrets with `VITE_*`)
- **Single InstaBox Backend**:
  - Build Command: `cd backend && npm ci && npm run build`
  - Start Command: `cd backend && node dist/server.js`
  - Runtime: Node.js `22.x`

## 3. Startup & Migration Sequence
On boot (`backend/src/server.ts`):
1. Validates required environment variables (`BETTER_AUTH_SECRET`, `JWT_SECRET` ≥ 32 chars in `production`, `DATABASE_URL`).
2. Connects shared `pg.Pool` (`max: PG_POOL_MAX || 10`, `statement_timeout: 10000ms`).
3. Acquires PostgreSQL advisory lock and runs forward-only migrations `001`–`012`.
4. Verifies application & Better Auth tables (`verifyRequiredSchema()`).
5. Recovers expired/interrupted `sync_jobs` (`recoverExpiredJobs()`).
6. Starts HTTP server; `/health/ready` returns `200` only after steps 1–5 succeed.

## 4. Database Release Checklist (Manual Approval Required)
1. Confirm target `DATABASE_URL` is production Neon (never test/staging).
2. Create an encrypted logical backup:
   ```bash
   pg_dump --format=custom --no-owner --no-privileges "$NEON_DIRECT_URL" | gpg --symmetric --cipher-algo AES256 -o codepulse_$(date -u +%Y%m%dT%H%M%SZ).dump.gpg
   ```
3. Verify `schema_migrations` history before deployment.
4. Deploy backend (`workflow_dispatch` with `confirm_release=DEPLOY` + `production` environment approval).
5. Verify `GET /health/ready` -> `200`, sign-in, `/api/profile`, and manual `/api/sync`.

## 5. Failure Modes & Recovery
- **InstaBox Restart / Crash**: Vercel continues serving static UI; backend restarts, `recoverExpiredJobs()` reclaims expired sync leases cleanly (`claim_generation` increments, stale workers fenced).
- **Neon Temporary Outage**: `/health/ready` flips to `503`; API routes return controlled `5xx` without crashing; pool recovers automatically once Neon returns.
- **Release Rollback**:
  - Frontend: `vercel rollback` in Vercel Dashboard/CLI.
  - Backend: Re-deploy previous known-good release tag and verify `/health/ready`.
  - Database: Never drop tables/data; use backward-compatible forward fixes (`012_performance_indexes` can be non-destructively dropped if ever needed).
