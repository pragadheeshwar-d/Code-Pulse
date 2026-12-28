# 15 — Performance and Scalability Audit

## 1. Test Environment & Baseline Measurements

- **Hardware / Runtime**: Windows 11 x64, Intel Core i3-1315U (8 logical CPUs), 15.59 GB RAM, Node.js `v26.15.1`, isolated `embedded-postgres` v19.0 (`PG_POOL_MAX=10`, `RATE_LIMIT_MAX=100000`).
- **Startup & Build Times**:
  - Backend `createApp().listen(0)`: **`21.7 ms`**
  - Isolated PG cluster start: **`5680.5 ms`**, 13 migrations: **`1279.1 ms`**
  - Frontend `tsc --noEmit` + `vite build`: **`83.50 s`** total (`40.14 s` Vite build)
  - Memory footprint post-load: **`243.6 MB` RSS**, **`111.9 MB` heapUsed**

## 2. Controlled Load Test Results (Local Isolated Environment)

| Endpoint | Concurrency | Requests | Errors | RPS | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `GET /health/ready` | 1 | 20 | 0 | 278.4 | 3.45 | 6.47 | 6.47 |
| `GET /health/ready` | 10 | 50 | 0 | 43.0 | 13.99 | 752.42 | 1160.96 |
| `GET /health/ready` | 25 | 100 | 0 | 581.0 | 37.45 | 72.85 | 79.58 |
| `GET /health/ready` | 50 | 150 | 0 | 685.6 | 68.24 | 80.25 | 82.18 |
| `GET /health/ready` | 100 | 200 | 0 | 873.3 | 104.48 | 139.75 | 152.94 |
| `GET /api/leaderboard/global` | 10 | 50 | 0 | 688.4 | 13.79 | 18.71 | 20.81 |
| `GET /api/leaderboard/global` | 50 | 150 | 0 | 872.1 | 61.01 | 74.33 | 76.08 |
| `GET /api/profile` (Auth Bearer) | 25 | 100 | 0 | 532.9 | 45.03 | 59.97 | 60.92 |

*(Note: `healthReady_c10` p95 spike to `752.42 ms` reflects initial `pg.Pool` connection establishment and Better Auth/schema warm-up. Concurrency 250/500 not run on local laptop to avoid local socket exhaustion; local benchmarks do not guarantee production Neon/InstaBox capacity.)*

## 3. Bottlenecks & Scalability Risks

1. **P2 — `charts-vendor` Frontend Bundle Size (`569.04 kB` / `159.58 kB` gzip)**: Exceeds 500 kB Vite warning; `ProfilePage.tsx` static+dynamic import defeats chunk splitting.
2. **P2 — Unbounded `LeetCodeCollector.questionMetaCache` Map**: In-memory `Map` lacks TTL/LRU eviction.
3. **P2 — `PG_CONNECT_TIMEOUT_MS=5000` Risk on Neon Auto-Suspend**: Cold Neon wakeups can take 2–6s, risking transient connection timeouts.
4. **Provider Limitations**: Vercel (static SPA CDN), Single InstaBox (single Node.js process, vertical scaling limit), Neon PostgreSQL (compute auto-suspend cold start + connection pool limits).
