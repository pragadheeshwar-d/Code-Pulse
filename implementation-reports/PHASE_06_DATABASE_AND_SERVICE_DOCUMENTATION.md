# Phase 6 Database and Service Documentation

## 1. PostgreSQL Migrations Inventory (`001`–`012`)
All migrations are defined in `backend/src/db/postgres-schema.ts` and executed under a PostgreSQL advisory lock by `postgresAdapter.runMigrations()`:
- `001_initial_core_schema`: Core `users`, `platform_accounts`, `stat_snapshots`, `problems`, `user_problems`, `activity_records`, `goals`, `contests`, `contest_results`, `sync_logs`, `user_settings`, `platform_topics`.
- `002_ownership_and_outbox`: Verification/ownership and historical replication outbox tables.
- `003_sync_jobs`: `sync_jobs` and `sync_job_platforms` tables + `idx_sync_jobs_user_status`.
- `004_complete_application_schema`: Complete application columns and constraints.
- `005_verification_and_profile_columns`: `verification_challenges` + profile metadata.
- `006_analytics_and_leaderboard_columns`: Analytics & leaderboard support columns.
- `007_leaderboard_full_columns`: `leaderboard_scores`, `leaderboard_follows`, `leaderboard_preferences`.
- `008_settings_full_columns`: Extended `user_settings` and profile sections.
- `009_active_active_sync_leases`: `claim_token`, `claim_generation`, `lease_expires_at`, `worker_node_id`, `attempts` on `sync_jobs` (retained for single-server crash/restart lease fencing).
- `010_portals_and_rbac`: `institutions`, `institution_members`, `batches`, `assignments`, `student_invites`, `audit_logs`, `csv_import_jobs`.
- `011_better_auth_indexes`: Indexes on Better Auth `"session"`, `"account"`, `"verification"`.
- `012_performance_indexes`: 13 composite/partial indexes for dashboard snapshots, activity, problems, sync logs, goals, leaderboard, sync leases, and institutional memberships.

*(Historical columns/tables from `002`/`009` are preserved for migration history integrity and single-server lease fencing; no destructive schema drops were performed.)*

## 2. Synchronization Lifecycle & Concurrency Limits
1. **Request & Auth**: Authenticated user calls `POST /api/sync` (`requireAuth`).
2. **Duplicate Prevention**: `enqueueSyncJob()` acquires `pg_advisory_xact_lock(hashtext(userId))` and rejects duplicate active jobs.
3. **Queue Admission**: Enforces `SYNC_MAX_PENDING_JOBS=50`.
4. **Job Claiming & Semaphores**: `processSyncJob()` acquires a global job slot (`SYNC_MAX_CONCURRENT_JOBS=3`), atomically claims the job (`claim_token`, `claim_generation + 1`, `lease_expires_at`), and spawns platform syncs bounded by a per-job semaphore (`SYNC_MAX_CONCURRENT_PLATFORMS=2`). Effective maximum concurrent external platform requests = `3 × 2 = 6`.
5. **Lease Renewal & Fencing**: Periodic `renewJobLease()` extends `lease_expires_at`; `completeJob()` and `updatePlatformStatus()` verify `claim_token` and `claim_generation` inside transactions (`FOR UPDATE`).
6. **Restart Recovery**: On backend boot, `recoverExpiredJobs()` re-queues/re-claims any `running` job whose `lease_expires_at < NOW()`.
