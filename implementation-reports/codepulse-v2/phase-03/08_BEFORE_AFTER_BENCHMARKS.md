# 08 — Before-and-After Benchmarks

- **Dataset**: 500 synthetic students, 1 institution, 500 `leaderboard_scores` rows (isolated `embedded-postgres` v19.0, Windows 11 x64, Node.js `v26.15.1`).
- **Evidence Log**: `evidence/phase3-benchmark.log`

| Metric | Before (Legacy Waterfall) | After (Cold Cache) | After (Warm Cache) | Improvement |
|---|---:|---:|---:|---:|
| **Student dashboard DB queries** | 17 | 15 | **0** (within 5s version TTL) | **100%** reduction |
| **Professor overview DB queries** | 5+ (incl. global `user_problems` scan) | 5 (scoped) | **3** (authoritative authz only; 0 data queries) | **40%–100%** data query reduction |
| **Frontend dashboard API requests** | 10 (`Promise.all`) | 1 (`/api/dashboard/summary`) | **1** (0 on L1 IndexedDB hit) | **90%–100%** reduction |
| **Student dashboard latency / p95** | 1940.19 ms | 21.73 ms | **5.10 ms** (p95) | **99.7%** faster |
| **Professor overview latency** | — | 14.51 ms | **4.92 ms** (avg) | **66.1%** faster |
| **Cache hit rate** | 0% | 0% | **98.6%** | **+98.6%** |
| **Process memory usage** | — | — | **141.6 MB RSS / 60.9 MB heapUsed** | Bounded |
