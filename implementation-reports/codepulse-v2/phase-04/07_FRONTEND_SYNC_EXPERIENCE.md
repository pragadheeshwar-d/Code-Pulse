# 07 — Frontend Synchronization Experience

- **API Client & Bounded Polling** (`frontend/src/services/api.ts`):
  - Added `SyncEligibility`, `SyncJobStatusResponse`, `api.getSyncEligibility()`, and `api.getSyncJobStatus()`.
  - Implemented `pollSyncJobToCompletion` with exponential backoff (`1500ms` → `6000ms` cap when unchanged), `document.hidden` throttling, `AbortSignal` cancellation, and automatic stop on terminal states (`completed`, `partially_completed`, `failed`).
- **Header & Platforms UI** (`frontend/src/components/Header.tsx`, `frontend/src/pages/PlatformsPage.tsx`, `frontend/src/App.tsx`):
  - Removed unintended page-load auto-sync trigger from `App.tsx`.
  - Fetches `GET /api/sync/eligibility` on authentication and after sync completion.
  - Disables `Sync Now` when ineligible, displays local cooldown countdown (`Next in Xh Ym`), remaining daily quota (`X/4`), active job status, and per-platform status / partial failure errors.
  - Prevents duplicate clicks via `isSyncing` guard.
