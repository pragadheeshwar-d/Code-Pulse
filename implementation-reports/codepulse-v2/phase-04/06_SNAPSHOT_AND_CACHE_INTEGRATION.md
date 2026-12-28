# 06 — Snapshot Persistence & Cache Integration

- **Unchanged Snapshot Deduplication** (`backend/src/services/sync.service.ts`):
  - Preserves `computeSnapshotContentHash()` to skip duplicate `stat_snapshots` inserts when normalized statistics are unchanged (`runtimeCounters.skippedUnchangedSnapshots`).
  - Preserves `platform_accounts.last_synced_at` and `sync_logs` freshness metadata without unnecessarily invalidating unchanged statistic payloads.
- **Scoped Cache Invalidation**:
  - When statistics change, bumps `student:{userId}`, `public_profile:{userId}`, and `leaderboard:global` in `cache_versions` within the authoritative transaction.
- **Partial Failure Preservation**:
  - Failed platform syncs do not overwrite previous valid `stat_snapshots` or replace valid metrics with zeros; jobs resolve to `partially_completed` when some platforms succeed and others fail.
