# 06 — Balanced Data Retention Implementation

- **Service**: `backend/src/services/retention.service.ts` (`runBalancedRetention`, `getRetentionConfig`).
- **Safe Defaults**: `RETENTION_ENABLED=false`, `RETENTION_DRY_RUN=true`, `DAILY_SNAPSHOT_RETENTION_DAYS=90`, `SUCCESSFUL_SYNC_LOG_RETENTION_DAYS=30`, `FAILED_SYNC_LOG_RETENTION_DAYS=90`, `SECURITY_LOG_RETENTION_DAYS=180`, `RETENTION_BATCH_SIZE=500`.
- **Guarantees**: Aggregates `weekly_stat_aggregates` idempotently before pruning old `stat_snapshots`, always preserves the latest snapshot per `platform_account_id`, and never touches `assignment_problems` or `institution_members`.
