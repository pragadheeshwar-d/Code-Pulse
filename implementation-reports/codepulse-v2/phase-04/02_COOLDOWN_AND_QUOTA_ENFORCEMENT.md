# 02 — Cooldown and Quota Enforcement

- **Migration `016_sync_quotas_and_circuit_breakers`** (`backend/src/db/postgres-schema.ts`):
  - Added `sync_admissions` table (`id`, `user_id`, `job_id`, `request_type`, `platform`, `admitted_at`) with index `idx_sync_admissions_user_type_admitted`.
  - Added `initial_sync_history` table (`UNIQUE(user_id, platform)`) to prevent unlink/relink initial-sync abuse.
- **Atomic Admission** (`backend/src/services/syncJob.service.ts`):
  - Uses `pg_advisory_xact_lock(hashtext(userId))` inside `withAuthoritativeTransaction`.
  - Checks active job (`queued`/`running` with non-expired lease) → idempotent return without consuming quota or restarting cooldown.
  - Enforces 6-hour cooldown and 4-per-rolling-24h quota across `POST /api/sync` and `POST /api/sync/:platform`, returning HTTP `429` with `Retry-After` header and `COOLDOWN_ACTIVE` / `DAILY_QUOTA_EXHAUSTED`.
- **Eligibility Endpoint**: Added `GET /api/sync/eligibility` returning `eligible`, `reason`, `lastAcceptedSyncAt`, `lastSuccessfulSyncAt`, `nextEligibleAt`, `remainingDailyQuota`, `dailyQuotaLimit`, `cooldownSeconds`, `activeJobId`, `connectedPlatforms`, and `retryAfterSeconds`.
