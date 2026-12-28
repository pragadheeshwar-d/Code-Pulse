# Stage 1 — Repository Audit & Architecture Discovery

## 1. Release Candidate Baseline
- **Git Branch**: `main`
- **Base Commit**: `300dbf05495c36ef251226aafabb09ac4bf82763`
- **PostgreSQL Migrations**: `001`–`012` (`012_performance_indexes` latest).
- **Lockfiles**: `package-lock.json`, `backend/package-lock.json`, `frontend/package-lock.json`, `services/atcoder-verifier/package-lock.json`, `gateway-worker/package-lock.json`.

## 2. Key Reference Audit
| Symbol / Path | Current State | Two-Server Architecture Compatibility |
|---|---|---|
| `gateway-worker/` | Present with `RETIRED.md`; `src/index.ts` uses random `shuffleOrigins` & CF Cache | Will be upgraded to deterministic Durable Object coordinator (`A`/`B`), runtime budget, circuit breaker, and safe failover, then `RETIRED.md` removed |
| `failover-controller/` | Retired historical directory | Remains excluded (no separate failover-controller service; Durable Object is authoritative coordinator) |
| `backend/src/db/postgres-fencing.ts` | Supports `DEPLOYMENT_MODE=active-active` & `NODE_ROLE=active` | Compatible with both Server A (`codepulse`) and Server B (`codepulse1`) writing to Neon |
| `backend/src/middleware/write-admission.middleware.ts` | Non-blocking activity tracker | Compatible with two active-capable backends |
| `backend/src/services/syncJob.service.ts` | Uses `pg_advisory_xact_lock`, `claim_token`, `claim_generation`, `lease_expires_at`, `worker_node_id` | Compatible; will add periodic `recoverExpiredJobs()` loop + graceful draining stop-claim hook |
| `backend/src/auth/auth.ts` | PostgreSQL-backed Better Auth sessions + `bearer()` plugin | Compatible across A & B when both share `DATABASE_URL`, `BETTER_AUTH_SECRET`, `JWT_SECRET`, and `BETTER_AUTH_URL=https://<gateway-origin>` |
| `frontend/src/services/api.ts` | Uses single `VITE_API_BASE_URL` | Points directly to Cloudflare Gateway Worker origin |
