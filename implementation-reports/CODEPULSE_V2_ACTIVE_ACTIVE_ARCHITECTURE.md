# CodePulse V2 — Three-Server Active-Active Architecture & Runbook [SUPERSEDED]

> **SUPERSEDED**: This multi-server Cloudflare Gateway architecture is permanently cancelled. See `implementation-reports/FINAL_SINGLE_BACKEND_ARCHITECTURE.md` and `implementation-reports/PRODUCTION_DEPLOYMENT_RUNBOOK.md` for the active single-backend architecture (`Vercel Frontend -> Single InstaBox Backend -> Neon PostgreSQL`).

## 1. Architecture Diagram
```mermaid
flowchart LR
  FE["Vercel Frontend (codepulse-tracker.vercel.app)\nVITE_API_GATEWAY_URL"] --> GW["Cloudflare API Gateway Worker\n(gateway-worker/src/index.ts)"]
  GW -->|"Healthy Randomized Routing"| A["InstaBox Server A (codepulse-a)\nDEPLOYMENT_MODE=active-active"]
  GW -->|"Healthy Randomized Routing"| B["InstaBox Server B (codepulse-b)\nDEPLOYMENT_MODE=active-active"]
  GW -->|"Healthy Randomized Routing"| C["InstaBox Server C (codepulse-c)\nDEPLOYMENT_MODE=active-active"]
  A --> Neon["Shared Neon PostgreSQL\n(Migrations 001-009)"]
  B --> Neon
  C --> Neon
```

## 2. Key V2 Changes Implemented Locally
- **Active-Active Mode (`DEPLOYMENT_MODE=active-active`, `NODE_ROLE=active`)**:
  - `backend/src/middleware/write-admission.middleware.ts`, `backend/src/db/postgres-fencing.ts`, `backend/src/server.ts`, `backend/src/app.ts`: All 3 servers accept concurrent authorized reads/writes using PostgreSQL atomic transactions, row-level locks, unique constraints, and `pg_advisory_xact_lock` — no single-primary `ownership_state` bottleneck and no periodic 20s/60s heartbeat queries (Neon auto-suspends cleanly).
- **Manual-Only Synchronization & Job Deduplication**:
  - `backend/src/db/postgres-schema.ts` (`009_active_active_sync_leases`): Adds `worker_node_id`, `lease_expires_at`, and partial unique index `idx_sync_jobs_active_user` on `sync_jobs(user_id) WHERE status IN ('queued', 'running')`.
  - `backend/src/services/syncJob.service.ts`: Concurrent `POST /api/sync` across Servers A/B/C atomically returns the same active `jobId` (`202 Accepted`), and `claimJob` supports atomic lease recovery on expired claims.
- **Cloudflare API Gateway (`gateway-worker/`)**:
  - Health-aware distributed routing across `BACKEND_ORIGINS`, Cache API 30s unhealthy exclusion, idempotent-only retries, CORS allowlist, `Set-Cookie`/`Authorization` forwarding, `503` when all backends are unavailable.
- **Frontend (`frontend/src/services/api.ts`, `frontend/src/lib/auth-client.ts`, `frontend/src/services/primaryDiscovery.ts`)**:
  - Uses `VITE_API_GATEWAY_URL` as the centralized gateway; obsolete hardcoded InstaBox URLs removed.

## 3. Exact Production Deployment Commands (Awaiting Explicit Approval)
1. **Apply Migration `009_active_active_sync_leases` to Neon**:
   - Automatic on first server startup via `postgresAdapter.runMigrations()`.
2. **Deploy Servers A, B, C** (each with `DEPLOYMENT_MODE=active-active`, `NODE_ROLE=active`, `ENABLE_AUTO_SYNC=false`, `DB_DIALECT=postgres`, shared `DATABASE_URL` & `BETTER_AUTH_SECRET`, and unique `NODE_ID=codepulse-a` / `codepulse-b` / `codepulse-c`):
   ```bash
   cd /data/codepulse/app/backend && npm install && npm run build && setsid -f node dist/server.js > /data/codepulse/backend.log 2>&1 < /dev/null
   ```
3. **Deploy Cloudflare Gateway (`gateway-worker/`)**:
   - Set `BACKEND_ORIGINS="https://5000-<a-id>.instabox.sh,https://5000-<b-id>.instabox.sh,https://5000-<c-id>.instabox.sh"` and run `wrangler deploy`.
4. **Deploy Vercel Frontend**:
   - Set `VITE_API_GATEWAY_URL="https://<your-gateway-worker>.workers.dev/api"` and run `vercel --prod --yes`.
