# 02 — Bounded Backend Cache Implementation (L2a/L2b)

- **Centralized Policy Registry**: `backend/src/cache/cache-policy.ts` (`CACHE_POLICY_REGISTRY`, `SENSITIVE_NON_CACHEABLE_FIELDS`, TTLs: 5m student dashboard/professor summary, 10m campus leaderboard, 15m stats/activity/analytics/global leaderboard/public profile, 24h metadata).
- **Layered Cache Service**: `backend/src/cache/layered-cache.ts`:
  - **L2a**: Bounded in-memory LRU (`CACHE_MEMORY_MAX_ENTRIES=5000`, `CACHE_MEMORY_MAX_MB=64`).
  - **L2b**: Bounded disposable SQLite `ReadCacheManager` (`backend/src/db/read-cache.ts`, `CACHE_DISK_MAX_MB=256`, `invalidateByPrefix`, `invalidateAll`, `pruneExpiredAndBounded`).
  - **Single-Flight Coalescing**: `inFlight` Map prevents duplicate concurrent DB fills and releases cleanly on error.
  - **Cleanup Lifecycle**: `startCleanupLoop` (`300s`) and `stopCleanupLoop` wired into `server.ts`.
