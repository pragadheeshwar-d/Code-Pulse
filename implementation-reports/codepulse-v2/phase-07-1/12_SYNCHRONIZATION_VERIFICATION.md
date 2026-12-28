# Phase 7.1 — Synchronization Verification

- **Policy Enforced**: `ENABLE_AUTO_SYNC=false`, `SYNC_COOLDOWN_HOURS=6`, `MAX_USER_SYNCS_PER_DAY=4`.
- **PostgreSQL Persistence Fixed (`backend/src/services/sync.service.ts`)**:
  - `withAuthoritativeTransaction` now persists `problems`, `user_problems`, `submission_evidence`, `activity_records` (authoritative replacement on full syncs, `GREATEST` on incremental syncs), `contests`, `contest_results`, `platform_accounts`, `stat_snapshots`, and `sync_logs`.
- **Verified in**: `backend/tests/phase4_sync_engine.test.ts` (`6/6` passed) and `backend/tests/pg_sync_stale_and_rbac.test.ts` (`3/3` passed).
