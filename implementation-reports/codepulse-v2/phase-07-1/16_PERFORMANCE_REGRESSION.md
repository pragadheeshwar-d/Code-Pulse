# Phase 7.1 — Performance Regression

- **500-User Super Admin Benchmark (`backend/tests/phase7_super_admin.test.ts`, `phase7-benchmark.log`)**:
  - `adminDashboardMs`: `11.69 ms`
  - `userDirectoryPage50Ms`: `12.84 ms`
- **Backend Regression Execution Timing**:
  - Phase 7.1 Pass 1 (`task-1649`): `260.55s` (`tests 87%, import 12%, transform 1%`) — consistent with warm-cache execution (`219.40s` in Phase 7 Pass 2), confirming the earlier `1999.07s` run was caused by cold module import/transform I/O (`73%` import time).
