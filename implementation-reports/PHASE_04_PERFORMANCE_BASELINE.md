# Phase 4 Performance Baseline Report

## 1. Local Benchmark Environment
All measurements were captured locally against an isolated `embedded-postgres` (PostgreSQL 19.0) instance and a single `node backend/dist/server.js` process (`ENABLE_AUTO_SYNC=false`, `READ_CACHE_ENABLED=false`).
- **OS / Kernel**: `Linux sandbox 7.3.10-astraa-btf #5 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`
- **CPU**: 8 vCPUs
- **Memory**: 14 GiB RAM, 4.0 GiB Swap
- **Node.js**: `v22.24.0`
- **Database**: Isolated `embedded-postgres` v19.0 (`max_connections=100`, `shared_buffers=128MB`)
- **Dataset Seeded**: 100 users, 500 `platform_accounts` (5 per user), 1,500 `stat_snapshots`, 50 `problems`, 500 `user_problems`, 300 `activity_records`, 50 `goals`, 10 `sync_logs`, 100 `leaderboard_scores`.

> Note: These measurements represent local isolated hardware capacity, not measured InstaBox or Neon production capacity.

## 2. Baseline Measurements (Before Phase 4 Optimization)
- **Backend Startup to `/health/ready` 200**: `926.53 ms` (seeded) / `1890.48 ms` (cold empty DB)
- **Idle Backend RSS**: `130.30 MB`
- **Peak Backend RSS (10-VU baseline)**: `162.01 MB`
- **PostgreSQL Index Count (`public` schema)**: `98` indexes

### Baseline Endpoint Latency & Throughput (100 requests @ 10 concurrent users)
| Endpoint | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Errors |
|---|---:|---:|---:|---:|---:|---:|
| `GET /health/live` | 2576.51 | 2.63 | 8.78 | 10.39 | 10.39 | 0 |
| `GET /health/ready` | 951.76 | 9.04 | 27.56 | 29.34 | 29.34 | 0 |
| `GET /api/profile` | 384.31 | 24.55 | 36.78 | 41.96 | 41.96 | 0 |
| `GET /api/stats` | 508.62 | 19.29 | 22.47 | 23.52 | 23.52 | 0 |
| `GET /api/stats/history?period=30d` | 514.55 | 18.69 | 26.80 | 30.54 | 30.54 | 0 |
| `GET /api/analytics` | 459.01 | 21.01 | 25.82 | 27.95 | 27.95 | 0 |
| `GET /api/problems?limit=50` | 562.61 | 16.71 | 25.20 | 28.52 | 28.52 | 0 |
| `GET /api/goals` | 643.72 | 15.40 | 18.70 | 20.11 | 20.11 | 2 (429 rate-limit) |

## 3. Confirmed Bottlenecks Identified
1. **Sequential Scans on `stat_snapshots`**: `EXPLAIN (ANALYZE, BUFFERS)` on `stat_snapshots` showed `Seq Scan on stat_snapshots` (`Rows Removed by Filter: 1497`, `69` shared buffers hit) due to missing composite indexes on `(platform_account_id, recorded_at DESC)` and `(user_id, platform, recorded_at DESC)`.
2. **N+1 Snapshot Loops in `AnalyticsService`**: `getDashboardOverview()` and `getProblemsSolvedHistory()` looped over each connected `platform_account` and executed individual `SELECT * FROM stat_snapshots ... ORDER BY recorded_at DESC LIMIT 1` queries per account.
3. **Unbounded Synchronization Fan-Out**: `SyncJobService.processSyncJob()` used `Promise.all(SYNC_JOB_PLATFORMS.map(...))` with no job-level or platform-level concurrency semaphore and no pending queue guard.
4. **Missing Runtime Observability**: No lightweight runtime metrics endpoint existed for event-loop delay (`monitorEventLoopDelay`), heap/RSS, DB pool counts, or sync job counters.
5. **Unbounded `/api/problems` Query Limit & Duplicate Frontend GETs**: `GET /api/problems?limit=...` had no upper bound, and `frontend/src/services/api.ts` did not coalesce concurrent identical GET requests.
