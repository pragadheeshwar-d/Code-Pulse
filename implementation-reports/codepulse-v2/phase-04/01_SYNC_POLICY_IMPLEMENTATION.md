# 01 — Synchronization Policy Implementation

- **Policy Configuration** (`backend/src/config/sync-policy.ts`):
  - `ENABLE_AUTO_SYNC=false` (automatic periodic synchronization disabled; `runAutoSyncCycle()` returns `{ skipped: true, reason: 'manual_only' }`).
  - `SYNC_COOLDOWN_HOURS=6` (`21600` seconds).
  - `MAX_USER_SYNCS_PER_DAY=4` (rolling 24-hour window).
  - `MAX_CONCURRENT_SYNC_JOBS=3` (supports `SYNC_MAX_CONCURRENT_JOBS`).
  - `MAX_CONCURRENT_PLATFORMS_PER_JOB=2` (supports `SYNC_MAX_CONCURRENT_PLATFORMS`).
  - `MAX_PENDING_SYNC_JOBS=50` (supports `SYNC_MAX_PENDING_SYNC_JOBS`).
  - `SYNC_PLATFORM_MAX_ATTEMPTS=3`, `SYNC_RETRY_BASE_DELAY_MS=1000`, `SYNC_RETRY_MAX_DELAY_MS=30000`, `SYNC_PLATFORM_TIMEOUT_MS=30000`.
- **Startup Validation**: `server.ts` calls `getSyncPolicyConfig()` during `bootstrap()` and fails fast on invalid or negative values.
- **Unintended Trigger Removal**: Removed the 15-minute auto-sync-on-load trigger in `frontend/src/App.tsx`.
