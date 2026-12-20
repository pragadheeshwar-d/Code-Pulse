# Current Architecture — CodePulse

> **Audit Date**: 2026-12-20 | **Branch**: `main` (`71606da`) | **Status**: Transitional (Dual SQLite + PostgreSQL, Worker/D1 deleted in working tree)

## 1. Repository Inventory
- **Frontend**: `frontend/` — React `18.3.1`, Vite `6.1.0`, TypeScript `5.7.3`, Tailwind CSS `3.4.17`, Recharts `2.15.1`, Better Auth client `1.7.7`.
- **Backend**: `backend/` — Node.js + Express `4.21.2`, TypeScript `5.7.3`, `better-auth` `1.7.7`, `pg` `8.23.1`, `node-cron` `3.0.3`, `helmet`, `cors`, `express-rate-limit`.
- **Database Layer**:
  - `backend/src/db/adapter/postgres.adapter.ts`: `pg.Pool` (`max: 10`, `idleTimeoutMillis: 30000`, `statement_timeout: 10000`) + advisory-locked migrations (`postgres-schema.ts`, 8 migrations).
  - `backend/src/db/database.ts`: `node:sqlite` (`DatabaseSync`, WAL mode) for local SQLite / test fixtures.
  - `backend/src/db/read-cache.ts`: Local SQLite read-through cache (`/data/codepulse/cache/read-cache.sqlite`).
  - `backend/src/db/postgres-fencing.ts`: `ownership_state` lease acquisition, renewal (`startOwnershipRenewalWorker`), and `withPostgresFencedTransaction`.
- **Cloudflare Worker (`worker/`, `wrangler.jsonc`)**: Deleted in current working tree (`git status -s` shows `D`).
- **Hosting / Routing**: `vercel.json` (SPA rewrite `/(.*) -> /index.html`), `frontend/src/services/primaryDiscovery.ts` (probes InstaBox candidates `codepulse` / `codepulse1` via `/health/ready`).

## 2. Current Architecture Diagram

```mermaid
flowchart LR
  User["Browser / React 18 SPA (Vercel)"] -->|"PrimaryDiscoveryManager (/health/ready)"| A["Server A: codepulse (Express)"]
  User -.->|"Failover"| B["Server B: codepulse1 (Express)"]
  A -->|"Better Auth + SyncJobs + Postgres Paths"| Neon["Neon PostgreSQL (Shared)"]
  A -->|"Legacy getDb() fallback / Local ReadCache"| SQLiteA["Local SQLite (Server A)"]
  B -->|"Legacy getDb() fallback / Local ReadCache"| SQLiteB["Local SQLite (Server B)"]
  A -->|"Collectors (LC/CF/CC/GFG/AtCoder/GH)"| Ext["External Platforms"]
```
