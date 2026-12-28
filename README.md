# CodePulse

CodePulse is a competitive programming progress tracker, institutional learning portal, and analytics platform unifying LeetCode, Codeforces, CodeChef, GeeksforGeeks, AtCoder, and GitHub.

## Production Architecture

```
Vercel Frontend (React / Vite)  ──HTTPS──▶  Single InstaBox Backend (Node.js / Express)  ──TLS──▶  Neon PostgreSQL
```

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite 6, Tailwind CSS, deployed on **Vercel**. Communicates directly with the backend via `VITE_API_BASE_URL`.
- **Backend (`backend/`)**: Single **InstaBox** Node.js 22 / Express server with **Better Auth** (PostgreSQL-backed sessions + Bearer fallback), bounded manual synchronization (`SyncJobService`), and runtime metrics (`GET /api/admin/metrics`).
- **Database**: **Neon PostgreSQL** (`DB_DIALECT=postgres`, migrations `001`–`012` in `backend/src/db/postgres-schema.ts`). SQLite is supported only for local development/test fixtures.
- **Auxiliary Service (`services/atcoder-verifier/`)**: Optional local AtCoder affiliation verification service runnable on the same InstaBox host.

*(Legacy `gateway-worker/`, `services/failover-controller/`, and `services/failover-proxy/` are retired and excluded from all runtime, build, and CI/CD paths.)*

## Local Prerequisites
- **Node.js**: `22.x` (see `.nvmrc`)
- **npm**: `10.x`

## Installation
```bash
npm ci
(cd backend && npm ci)
(cd frontend && npm ci)
(cd services/atcoder-verifier && npm ci)
```

## Environment Configuration
Copy `.env.example` to `.env` (never commit `.env`):
- `NODE_ENV`, `PORT`
- `DB_DIALECT=postgres`, `DATABASE_URL` (Neon TLS connection string in production)
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `JWT_SECRET`
- `FRONTEND_URL`, `CORS_ORIGIN`, `VITE_API_BASE_URL`
- `ENABLE_AUTO_SYNC=false` (manual synchronization default)
- `SYNC_MAX_CONCURRENT_JOBS=3`, `SYNC_MAX_CONCURRENT_PLATFORMS=2`, `SYNC_MAX_PENDING_JOBS=50`
- `PG_POOL_MAX=10`, `RATE_LIMIT_MAX=600`

## Development & Build Commands
```bash
# Backend typecheck & build
cd backend && npm run build

# Frontend typecheck & production build
cd frontend && npx tsc --noEmit && npm run build

# AtCoder verifier build
cd services/atcoder-verifier && npm run build
```

## Testing
```bash
# Backend regression & isolated PostgreSQL suite
cd backend && npm test

# AtCoder verifier tests
cd services/atcoder-verifier && npm test
```

## Health & Operational Endpoints
- `GET /health/live` — Liveness probe (no DB query; preserves Neon autosuspend)
- `GET /health/ready` — Readiness probe (verifies PostgreSQL connectivity + required app/Better Auth schema)
- `GET /health/database` — Database connectivity check
- `GET /api/admin/metrics` — Protected (`super_admin` only) runtime RSS/heap, event-loop delay, DB pool, HTTP latency, and sync job counters

## Troubleshooting
- **503 on `/health/ready`**: Verify `DATABASE_URL` connectivity and that migrations `001`–`012` completed cleanly.
- **Cross-origin cookies blocked in strict browsers**: Configure a shared apex domain (e.g., `app.<domain>` on Vercel and `api.<domain>` on InstaBox) or use HTTPS `SameSite=None; Secure`.
- **Production Operations**: See [docs/PRODUCTION_RUNBOOK.md](docs/PRODUCTION_RUNBOOK.md).
