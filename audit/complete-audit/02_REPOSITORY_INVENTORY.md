# 02 — Repository Inventory

Excluding `node_modules`, `.git`, `dist`, `build`, `coverage`, `.vite`, and `.next`, the repository contains **577 files**.

## 1. Top-Level Directory Breakdown

| Directory | File Count | Purpose | Status |
|---|---:|---|---|
| `backend/` | 120 | Express 4 + TypeScript API, Better Auth, collectors, sync engine, Vitest suite | Active |
| `frontend/` | 99 | React 18 + Vite 6 + Tailwind CSS SPA | Active |
| `database/` | 17 | Legacy SQLite schema (`schema.sql`), 13 SQL migrations, `migrate.js` | Legacy / Dev Fixture |
| `services/` | 56 | `atcoder-verifier` (optional), `memory-node`, retired `failover-controller` & `failover-proxy` | Mixed (Partially Retired) |
| `gateway-worker/` | 23 | Cloudflare API Gateway Worker (`wrangler.toml`, `src/*.ts`, `tests/`) | Retired in docs, Active in CI/CD |
| `scripts/` | 36 | Maintenance, backup, verification, audit scripts | Mixed |
| `docs/` | 99 | Architecture diagrams, phase audit docs, `PRODUCTION_RUNBOOK.md` | Documentation |
| `implementation-reports/` | 50 | Historical phase reports (`PHASE_03`..`PHASE_07`, `FINAL_SINGLE_BACKEND_ARCHITECTURE.md`) | Historical |
| `audit-reports/` | 12 | Prior audit reports | Historical |
| `.github/` | 3 | `ci.yml`, `deploy.yml`, `security.yml` | Active |
| `data/` | 3 | Local SQLite DB files (`.db`, `.sqlite`, `-wal`, `-shm`) | Local Dev Data |
| `scratch/` | 25 | Developer scratch files | Unclean / Non-production |
| `screenshots/` | 9 | Historical UI screenshots | Historical |
| `(root)` | 25 | `package.json`, `vercel.json`, `.env*`, `README.md`, `Server SSH.txt`, `foodbridge_paragraphs_dump.txt`, root `.md` reports | Cluttered |

## 2. Executable Applications, Services & Entry Points

| Component | Entry Point | Runtime / Port | Role |
|---|---|---|---|
| **Backend API** | `backend/src/server.ts` -> `backend/src/app.ts` | Node.js / Express (`PORT=5000`) | Authoritative REST API, Better Auth, SyncWorker |
| **Frontend SPA** | `frontend/src/main.tsx` -> `frontend/src/App.tsx` | Vite / React (`5173` dev, static `dist/` on Vercel) | User, Professor, Admin UI |
| **AtCoder Verifier** | `services/atcoder-verifier/src/server.ts` | Node.js / Express | Optional standalone AtCoder affiliation verifier |
| **Gateway Worker** | `gateway-worker/src/index.ts` | Cloudflare Workers | **Architecture Conflict**: Retired in docs, still in `deploy.yml` & `ci.yml` |
| **Memory Node** | `services/memory-node/src/server.ts` | Node.js | **Legacy**: Raft/quorum memory node for retired multi-server InstaBox |
| **Failover Controller / Proxy** | `services/failover-controller/`, `services/failover-proxy/` | Node.js / CF Worker | **Retired** (`RETIRED.md` present) |

## 3. Excluded Generated Artifacts (Documented)

- `*/node_modules/`: Installed npm dependencies.
- `backend/dist/`: Compiled CommonJS/ESM JS output from `tsc`.
- `frontend/dist/`: Production Vite bundle (`index.html`, CSS, JS chunks).
- `services/atcoder-verifier/dist/`: Compiled TS output.
