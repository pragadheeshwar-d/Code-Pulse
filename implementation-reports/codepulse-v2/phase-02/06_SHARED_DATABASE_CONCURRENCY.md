# 06 — Shared Database Concurrency

- **Two-Process Verification (`backend/tests/phase2_postgres_foundation.test.ts`)**:
  - Two independent Express HTTP servers (`serverA` and `serverB`) connected to the same isolated `embedded-postgres` instance verified:
    - Shared Better Auth / JWT session validation across servers (`register` on A -> `GET /api/auth/me` on B).
    - Cross-server request idempotency (`POST /api/goals` with `X-Idempotency-Key` on A -> replayed on B with `X-Idempotency-Replayed: true`, 1 row persisted).
    - Concurrent `POST /api/sync` across A and B -> single active `sync_jobs` row (`jobIdA === jobIdB`).
