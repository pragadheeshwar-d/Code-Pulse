# Phase 7.1 — Activity Heatmap Verification

- **Root Cause Fixed**: `backend/src/services/sync.service.ts` previously omitted `activity_records` inside `withAuthoritativeTransaction` (PostgreSQL mode).
- **Historical Correction Semantics**: Full syncs (`!isIncremental`) update `submission_count`, `solved_count`, `problems_solved`, and `submissions` with `EXCLUDED.*` so legitimate platform corrections take effect; incremental syncs (`isIncremental`) use `GREATEST(...)`.
- **Query & Date Normalization (`backend/src/services/analytics.service.ts`)**:
  - Extended lookback window to `366` days for leap-year and 52-week Monday-aligned coverage.
  - Normalized `Date` or ISO timestamp strings to `YYYY-MM-DD`.
  - Removed the `|| 1` fallback on `0`-count rows so zero-activity records do not render as active green cells.
- **Browser Evidence**: Verified in Chromium (`student-activity-heatmap.png`) showing active green cells, `Active Days: 22`, `Current Streak: 2 days`, `Max Streak: 10 days`, `Active Days This Month: 2`, and `Activity Growth: +100%`.
