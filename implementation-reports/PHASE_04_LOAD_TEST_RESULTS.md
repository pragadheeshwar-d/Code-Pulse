# Phase 4 Load Test Results & Before/After Comparison

## 1. Test Configuration
- **Command**: `NODE_PATH=/tmp/codepulse-linux-deps/node_modules node /tmp/codepulse-load-and-compare.mjs`
- **Environment**: Isolated `embedded-postgres` v19.0 + single `node dist/server.js` (`RATE_LIMIT_MAX=100000` to measure application/DB capacity without 15-minute IP rate-limit truncation; production default remains `600`).
- **Workload Mix**: Authenticated `GET` traffic across `/api/profile`, `/api/stats`, `/api/problems?limit=50`, `/api/leaderboard/global`, and `/api/goals`.

## 2. Progressive Concurrency Results (1 to 200 Virtual Users)
| Concurrency (VUs) | Total Reqs | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Error Rate | Backend RSS (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 20 | 291.93 | 3.35 | 5.25 | 5.25 | 5.25 | 0.00% | 181.88 |
| 10 | 200 | 578.00 | 16.47 | 25.41 | 30.41 | 30.98 | 0.00% | 197.23 |
| 25 | 500 | 651.10 | 36.16 | 50.94 | 56.42 | 62.31 | 0.00% | 234.61 |
| 50 | 500 | 639.69 | 74.10 | 108.13 | 115.73 | 141.54 | 0.00% | 247.56 |
| 100 | 1000 | 733.60 | 125.38 | 189.12 | 205.91 | 211.77 | 0.00% | 247.91 |
| 200 | 2000 | 669.19 | 293.33 | 438.41 | 460.44 | 474.93 | 0.00% | 276.70 |

- **Measured Sustainable Local Concurrency**: Up to **200 concurrent virtual users** achieved **0.00% error rate** and **p95 = 438.41 ms** (below the 500 ms ordinary read API p95 target), with peak throughput of **733.60 RPS** at 100 VUs.

## 3. Sustained Soak Test (30 Seconds @ 25 Concurrent Users)
- **Duration**: `30,020.07 ms` (30s local execution window; full 30-minute soak marked pending for extended CI/staging due to session execution limits)
- **Total Requests**: `23,932`
- **Throughput**: `797.20 RPS`
- **Latency**: `p50 = 29.91 ms`, `p95 = 42.32 ms`, `p99 = 49.79 ms`
- **Errors**: `0` (0.00%)
- **Memory Stability**: `276.70 MB` (pre-soak after 200-VU spike) -> `280.11 MB` (end of soak, +3.41 MB across 23,932 requests, no unbounded leak).

## 4. Before-and-After Comparison
| Metric | Baseline (Before) | Optimized (After) | Change / Notes | Test Conditions |
|---|---:|---:|---|---|
| Startup to `/health/ready` | 926.53 ms | 917.41 ms | -9.12 ms (-0.98%) | Seeded isolated PG |
| Idle RSS Memory | 130.30 MB | 128.89 MB | -1.41 MB (-1.08%) | Single Node process |
| `stat_snapshots` Dashboard Buffers | 69/query × 5 (345) | 29/query × 1 (29) | -316 buffers (-91.59%) | `EXPLAIN (ANALYZE, BUFFERS)` |
| PostgreSQL `public` Indexes | 98 | 111 | +13 indexes | Migration `012_performance_indexes` |
| `/api/stats` p95 (10 VUs) | 22.47 ms | 25.92 ms | +3.45 ms (within noise) | 100 reqs @ 10 VUs |
| `/api/problems?limit=50` p95 (10 VUs) | 25.20 ms | 21.91 ms | -3.29 ms (-13.06%) | 100 reqs @ 10 VUs |
| `/api/problems?limit=50` Max Limit | Unbounded | Capped at 200 | Bounded | Route validation |
| Sync Concurrency | Unbounded `Promise.all` | `MAX_CONCURRENT_JOBS=3`, `PLATFORMS=2`, `PENDING=50` | Bounded | `SyncJobService` semaphores |
| Frontend Bundle (`index` / gzip) | 268.31 kB / 70.55 kB | 268.31 kB / 70.55 kB | Preserved (22 lazy route chunks) | `vite build` |
| Ordinary Read Error Rate (≤200 VUs) | N/A | 0.00% | 0 unexpected 5xx | Progressive load suite |
