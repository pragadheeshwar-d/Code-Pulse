# 08 — Database Usage Optimization

## 1. Neon Compute & Write-Volume Reduction Strategy
1. **Consolidated Dashboard API**: Combine `/api/profile`, `/api/stats`, `/api/platforms`, `/api/goals` initial loads into a single `/api/dashboard/summary` endpoint backed by L2 `readCache.readThrough` + L1 IndexedDB SWR.
2. **Precomputed Aggregates**: Maintain `leaderboard_scores` and precomputed professor batch/department summaries updated **only on sync completion** (never on page view).
3. **Change-Detection Before Writes**: Compare incoming normalized `NormalizedProfileData` against latest `stat_snapshots` hash/values; skip snapshot insert if unchanged.
4. **Incremental Sync & Batching**: Use `sync_cursor` (already in Codeforces/AtCoder) and batch `INSERT ... ON CONFLICT DO NOTHING` for `user_problems` and `activity_records`.
5. **Neon Auto-Suspend Protection**:
   - `ENABLE_AUTO_SYNC=false` (no background cron waking Neon).
   - Router `/health` probes hit `/health/live` (in-memory, **zero DB queries**) for routine liveness; `/health/ready` checks DB only during startup/alternation/explicit readiness checks.
   - `PG_POOL_MAX=5` per server (max 10 across 2 servers during overlap).
   - Increase `PG_CONNECT_TIMEOUT_MS` default from `5000` to `12000` to survive Neon cold-start wakeups.
6. **Measured Baseline**: Current local isolated PG baseline (`c=25–100`) shows `532–873 RPS` with `0%` errors; Phase 3 instrumentation will record before/after query counts per page load.
