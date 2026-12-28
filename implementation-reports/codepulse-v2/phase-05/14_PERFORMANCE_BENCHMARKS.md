# 14 — Performance Benchmarks

- **Environment**: Isolated `embedded-postgres` v19.0, Windows 11 x64, Node.js `v26.15.1`
- **Evidence**: `evidence/phase5-benchmark.log`

| Workload | Students | Page Size | Latency |
|---|---:|---:|---:|
| **Campus Leaderboard (`GET /api/campus/leaderboard?department=CSE&limit=50`)** | 500 | 50 | **10.71 ms** |
| **Concurrent Direct Enrollment Race (`max_uses=2`)** | 4 simultaneous | — | Strictly **2** `201` / **2** `409` |
