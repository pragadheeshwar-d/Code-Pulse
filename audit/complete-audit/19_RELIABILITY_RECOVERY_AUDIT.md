# 19 — Reliability and Disaster Recovery Audit

## 1. Observed Reliability Mechanisms

- **Graceful Shutdown (`backend/src/server.ts`)**: Handles `SIGINT`, `SIGTERM`, `uncaughtException`; sets `isServerDraining = true` (`/health/ready` returns `503`), stops recovery loop and auto-sync, closes HTTP server with 10s force timer, and disconnects `pg.Pool`.
- **Sync Job Lease Recovery (`SyncJobService`)**: Startup `recoverExpiredJobs()` + 60s recovery loop reclaims expired `running` jobs (`claim_generation` fencing prevents stale workers from overwriting).
- **Request Correlation & Structured Logging**: `X-Request-Id` header assigned per request; `logStructured('error', 'http.request.error', ...)` logs 5xx errors; `GET /api/admin/metrics` exposes runtime metrics.

## 2. Reliability & Recovery Gaps

1. **P0 — Unawaited Background Sync Jobs on Shutdown**: `server.ts` shutdown calls `postgresAdapter.disconnect()` without draining/awaiting active `SyncJobService.processSyncJob()` promises, causing `Cannot use a pool after calling end on the pool` unhandled rejections.
2. **P2 — `unhandledRejection` Listener Logs Only**: `server.ts:90` logs unhandled rejections without metric incrementing or alerting.
3. **P2 — No Automated Neon Backup/Restore Verification**: Only manual `pg_dump` instructions exist in `docs/PRODUCTION_RUNBOOK.md`; no defined RTO/RPO SLA or automated restore test.
