# 01 — L1 Browser Cache Implementation

- **File Created**: `frontend/src/utils/browserCache.ts` (`codepulse_l1_cache` IndexedDB + bounded in-memory cache, `MAX_MEMORY_ENTRIES=120`, `MAX_IDB_ENTRIES=150`, schema version `v2`, `BroadcastChannel` cross-tab invalidation).
- **Integration**:
  - `frontend/src/services/api.ts`: `clearApiCache()` (called on logout, token changes, and mutations) invokes `clearAllBrowserCaches()`.
  - `frontend/src/App.tsx`: `fetchDashboardData` uses L1 SWR cache (`getBrowserCache` / `setBrowserCache`) backed by consolidated `api.getDashboardSummary()`, preserving eligible cached personal stats if the backend is unavailable.
- **Security**: Auth secrets, bulk professor exports, and admin records are excluded from persistent browser storage.
