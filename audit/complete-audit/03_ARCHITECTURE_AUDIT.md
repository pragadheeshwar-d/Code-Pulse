# 03 — Architecture Audit

## 1. Expected vs. Actual Architecture

### Expected (Approved) Architecture

```mermaid
flowchart LR
  U["Users"] --> FE["Vercel Frontend\n(React + Vite)"]
  FE -->|"HTTPS REST API\n(VITE_API_BASE_URL)"| BE["Single InstaBox Backend\n(Node.js + Express + Better Auth)"]
  BE -->|"PostgreSQL TLS (pg.Pool)"| DB["Neon PostgreSQL\n(Authoritative DB)"]
  BE -->|"HTTPS Collectors"| EXT["LeetCode / CodeChef / Codeforces\nGFG / AtCoder / GitHub"]
```

### Actual Current-State Architecture (with Discrepancies)

```mermaid
flowchart LR
  U["Users"] --> FE["Vercel Frontend\n(VITE_API_BASE_URL)"]
  FE -->|"Direct HTTPS (when no gateway)"| BE["InstaBox Backend\n(backend/src/app.ts)"]
  GW["Cloudflare Gateway Worker\n(gateway-worker/ — still in ci.yml & deploy.yml)"] -.->|"Rolling Deploy Still Configured\n(Server B + Gateway + Server A)"| BE
  BE -->|"verifyGatewayOrigin()\n(blocks direct traffic if GATEWAY_ORIGIN_SECRET set)"| BE
  BE -->|"pg.Pool (Primary)"| PG["Neon PostgreSQL"]
  BE -.->|"Fallback if !DATABASE_URL in app.ts"| SQL["SQLite Adapter\n(sqliteAdapter.connect())"]
  BE -.->|"Legacy Unused Modules"| LEG["backend/src/replication/*\nownership.ts, turso.ts"]
```

## 2. Architectural Discrepancies & Findings

1. **P0 — Conflicting CI/CD & Gateway Architecture (`.github/workflows/deploy.yml`, `ci.yml`, `.env.example`)**:
   - `deploy.yml` is titled `CodePulse Production Deployment (Rolling Two-Server)` and deploys `deploy-standby-b` (`codepulse1`), `deploy-gateway` (`gateway-worker` via `wrangler deploy`), and `deploy-primary-a` (`codepulse`).
   - `ci.yml` still installs, typechecks, and tests `gateway-worker`.
   - Root `.env.example` still defines `DEPLOYMENT_MODE=active-active`, `NODE_ROLE=active`, `GATEWAY_ORIGIN_SECRET=`, and `DATABASE_PATH=./data/codetrack.sqlite`.
2. **P1 — Active `verifyGatewayOrigin` & `sqliteAdapter` Wiring in `backend/src/app.ts`**:
   - `backend/src/app.ts:138` mounts `app.use(verifyGatewayOrigin)` globally. While it passes through when `GATEWAY_ORIGIN_SECRET` is unset, any environment with `GATEWAY_ORIGIN_SECRET` set will reject direct Vercel -> InstaBox requests with `403 ORIGIN_SIGNATURE_REQUIRED`.
   - `backend/src/app.ts:24-26` still calls `sqliteAdapter.connect()` when `!isPostgresEnabled()`, and `health/ready` / `health/database` still branch to `sqliteAdapter`.
3. **P2 — Legacy Multi-Server & Replication Dead Code in `backend/src/`**:
   - `backend/src/replication/*` (5 files), `backend/src/db/ownership.ts`, `backend/src/db/ownership-authority.ts`, `backend/src/db/replication.ts`, `backend/src/db/replication-receiver.ts`, `backend/src/db/turso.ts`, `backend/src/services/memoryClient.ts`, `services/memory-node/`, and `frontend/src/services/primaryDiscovery.ts` remain in the repository.
4. **Single Points of Failure**:
   - Single InstaBox backend instance (accepted by approved architecture; relies on graceful shutdown `SIGTERM`/`SIGINT` and `recoverExpiredJobs()` on restart).
   - Neon PostgreSQL compute auto-suspend cold starts (mitigated by `PG_CONNECT_TIMEOUT_MS=5000`, though `5000ms` may be tight on cold Neon wakeups).
