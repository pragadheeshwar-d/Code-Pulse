# 01 — Environment Baseline

## 1. Host & Runtime Environment

| Property | Observed Value |
|---|---|
| **Operating System** | Windows 11 Home Single Language (`win32`, `10.0.26300`, `x64`) |
| **CPU** | 13th Gen Intel(R) Core(TM) i3-1315U (8 logical processors) |
| **RAM** | 15.59 GB total (~6.59 GB free at audit start) |
| **Storage (`E:\`)** | 170,008,281,088 bytes (~158.3 GB) used, 829,845,274,624 bytes (~772.9 GB) free |
| **Node.js** | `v26.15.1` (Note: `.nvmrc` / CI specifies Node `22.x`) |
| **npm** | `11.21.3` |
| **Git** | `2.56.1.windows.2` (requires `safe.directory` on `E:\` due to non-ownership filesystem) |
| **Audit Working Directory** | `e:\Praga-P\New Files - Local Disk backup\New-backup\Progress Tracker` |

## 2. Git Repository State

- **Active Branch**: `main` (local backup branch `backup/with-practice-hub` also exists)
- **HEAD Commit**: `300dbf0` — `fix: guard getDb() in GoalService.deleteGoal for PostgreSQL production`
- **Remote (`origin`)**: `https://github.com/pragadheeshwar-d/Code-Pulse.git` (no embedded credentials)
- **Recent History**:
  - `300dbf0` fix: guard getDb() in GoalService.deleteGoal for PostgreSQL production
  - `89d754d` fix: guard getDb() in GoalService.createGoal for PostgreSQL production
  - `46a7655` feat: CodePulse V2 active-active architecture, hardened sync leases, portal RBAC & gateway
  - `aa23a2a` fix: implement PostgreSQL persistence for verification_challenges and confirmVerification
  - `f2c4e50` fix: migrate PATCH /api/profile post-update reads to postgresAdapter
- **Working Tree**: **Dirty** — 38 modified tracked files (`backend/src/*`, `.github/workflows/*`, `.env.example`, `frontend/*`, `gateway-worker/*`, `implementation-reports/*`, `README.md`, `vercel.json`) and 48+ untracked files/directories (`backend/src/middleware/gatewayOrigin.middleware.ts`, `backend/src/middleware/idempotency.middleware.ts`, `backend/src/utils/runtimeMetrics.ts`, `gateway-worker/src/*`, `implementation-reports/*`, `services/*/RETIRED.md`, `Server SSH.txt`). All preserved untouched.

## 3. Package Managers & Lockfiles

- Package manager: `npm` (no `pnpm-lock.yaml` or `yarn.lock`).
- Root `package-lock.json` present (`81,637` bytes).
- Independent `package.json` manifests (8 total):
  1. `package.json` (`codepulse-root`)
  2. `backend/package.json` (`codepulse-backend`)
  3. `frontend/package.json` (`codepulse-frontend`)
  4. `gateway-worker/package.json` (`codepulse-gateway-worker`) — no `node_modules` installed locally
  5. `services/atcoder-verifier/package.json` (`codepulse-atcoder-verifier`)
  6. `services/memory-node/package.json` (`instabox-memory-node`) — no `node_modules` installed locally
  7. `services/failover-controller/package.json` (retired)
  8. `services/failover-proxy/package.json` (retired)

## 4. Environment Variable Files Discovered (Values Redacted)

- `.env`, `.env.example`
- `backend/.env`, `backend/.env.example`
- `frontend/.env.example`, `frontend/.env.production`, `frontend/.vercel/.env.production.local`
- `services/atcoder-verifier/.env.example`
- `gateway-worker/.env.example`

**Observation**: During `npm test` in `backend/`, `dotenv.config()` loaded `BREVO_API_KEY` from `.env` / `backend/.env`, causing `tests/settings.test.ts` to make real outbound HTTP calls to `api.brevo.com` (returning `401 unauthorized` for unrecognized IP).
