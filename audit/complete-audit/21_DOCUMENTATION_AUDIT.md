# 21 — Documentation Audit

| Document | Claimed State | Actual Repository State | Discrepancy |
|---|---|---|---|
| `README.md` | Claims `gateway-worker/` is "excluded from all runtime, build, and CI/CD paths" | `.github/workflows/ci.yml` & `deploy.yml` still build, test, and deploy `gateway-worker/` | **Contradicts codebase** |
| `README.md` & `docs/PRODUCTION_RUNBOOK.md` | Claims PostgreSQL migrations `001`–`012` | `backend/src/db/postgres-schema.ts` has **`001`–`013`** (`013_request_idempotency`) | **Outdated** |
| `implementation-reports/FINAL_PRODUCTION_READINESS_REPORT.md` | Marks all categories `PASS` (Frontend, Backend, Database, Auth, Sync) | `npm test` exits `1` (unhandled rejection), `GET /api/users` & `/stats` leak `user_default`, `deploy.yml` deploys 2-server + CF Gateway | **Inaccurate / Historical** |
| `.env.example` (root) | Specifies `DEPLOYMENT_MODE=active-active`, `NODE_ROLE=active`, `GATEWAY_ORIGIN_SECRET`, `DATABASE_PATH` | `backend/.env.example` & `server.ts` specify `single-instance` PostgreSQL-only | **Contradicts `backend/.env.example`** |
| `README.md` | Specifies Node `22.x`, npm `10.x` | `.nvmrc` has `22`, CI uses `22`, local audit env is Node `v26.15.1` / npm `11.21.3` | **Minor version drift** |
