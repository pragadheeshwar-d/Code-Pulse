# 09 — Synchronization Performance Benchmarks

- **Environment**: Isolated `embedded-postgres` v19.0, Windows 11 x64, Node.js `v26.15.1`, simulated collector responses.
- **Evidence**: `evidence/phase4-benchmark.log`

| Concurrency | Admission Duration (ms) | Jobs Admitted | Deduplicated / Rejected |
|---:|---:|---:|---:|
| **10** | 1063.65 | 1 | 9 |
| **50** | 100.03 | 1 | 49 |
| **100** | 152.77 | 1 | 99 |

- Across all concurrency levels (`10`, `50`, `100`), atomic PostgreSQL advisory-locked admission guaranteed **exactly 1** job admitted per user per burst with zero duplicate jobs and zero cooldown/quota bypasses.
