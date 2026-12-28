# 21 — Performance Benchmarks & Two-Process Verification

- **Professor Dashboard Summary Benchmark** (`evidence/phase6-benchmark.log`):
  - Cold (`MISS`): `8.56 ms`
  - Warm (`HIT-MEMORY`): `3.26 ms`
- **Two-Process Verification** (`backend/tests/phase6_professor_courses_eval.test.ts`, Test 5):
  - Launched an independent Node.js child process (`node --import tsx`) connected to the same isolated `embedded-postgres` v19.0 DB and confirmed published announcement visibility and shared PostgreSQL state.
