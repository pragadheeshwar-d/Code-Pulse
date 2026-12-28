# 05 — Shared Job Queue and Lease Fencing

- **Job Queue** (`backend/src/services/syncJob.service.ts`):
  - Tracks `request_type` (`regular` | `initial`), `triggered_platform`, per-platform `sync_job_platforms` rows, lease ownership (`claim_token`, `claim_generation`, `worker_node_id`, `lease_expires_at`), and graceful drain (`drain()`).
  - Interrupted job recovery skips platforms already marked `completed` and resumes only pending/interrupted platforms.
- **Durable Write Fencing** (`backend/src/services/sync.service.ts`):
  - `syncPlatform()` accepts `options.claim` and verifies `sync_jobs` `FOR UPDATE` (`status = 'running'`, matching `claim_token`, `claim_generation`, and `worker_node_id`) inside the authoritative PostgreSQL transaction before writing `stat_snapshots`, `platform_accounts`, `user_problems`, or `cache_versions`.
  - Stale workers fail with `STALE_WORKER_FENCED`, increment `runtimeCounters.staleWorkerRejections`, and do not overwrite `platform_accounts.sync_status`.
