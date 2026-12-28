# 05 — Aggregates and Database Write Reduction

- **Snapshot Change Detection (`backend/src/services/sync.service.ts`)**:
  - Added canonical SHA-256 `computeSnapshotContentHash()` and `stat_snapshots.content_hash` column (Migration `015`).
  - Unchanged normalized syncs skip duplicate `stat_snapshots` inserts (incrementing `runtimeCounters.skippedUnchangedSnapshots`) while preserving `platform_accounts.last_synced_at`.
- **Weekly Aggregates**: `weekly_stat_aggregates` table (Migration `015`) populated idempotently before any daily snapshot retention pruning.
