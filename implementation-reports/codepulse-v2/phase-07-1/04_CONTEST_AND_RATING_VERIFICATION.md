# Phase 7.1 — Contest Participation & Rating History Verification

- **Root Cause Fixed**:
  1. `backend/src/services/sync.service.ts` now persists `contests` (`platform_contest_id`, `external_contest_id`, `title`, `name`, `contest_date`, `url`) and `contest_results` (`rank`, `problems_solved`, `rating_before`, `rating_after`, `rating_change`, `performance`, `recorded_at`) inside `withAuthoritativeTransaction`.
  2. `GET /api/dashboard/summary` (`backend/src/routes/api.routes.ts`) now includes `contests`, and `frontend/src/App.tsx` hydrates `setContests` on both L1 IndexedDB cache hits and fresh summary responses.
- **Participation Integrity**: `getContests()` joins `contest_results` + `contests` + verified `platform_accounts`, counting actual user participation rather than catalog contest count.
- **Browser Evidence**: Verified in Chromium (`student-contests-rating.png`) showing `Contests Participated: 2`, `Best Rank: #512`, `Highest Rating: 1842`, `Average Delta: +46`, and Rating Performance chart.
