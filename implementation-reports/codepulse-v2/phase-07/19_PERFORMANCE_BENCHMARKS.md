# Phase 7 — Performance Benchmarks

## 1. 500-User Super Admin Benchmark (`backend/tests/phase7_super_admin.test.ts`)

Recorded in `implementation-reports/codepulse-v2/phase-07/evidence/phase7-benchmark.log` against isolated embedded PostgreSQL seeded with 500 users:

| Metric | Measured Latency |
|---|---|
| `adminDashboardMs` (`GET /api/admin/dashboard/summary`) | `11.69 ms` |
| `userDirectoryPage50Ms` (50-user paginated directory query) | `12.84 ms` |

## 2. Interpretation

- Both Super Admin summary aggregation and 50-row paginated user directory queries execute in under `15 ms` on 500 users against isolated PostgreSQL without introducing secondary authoritative stores.
