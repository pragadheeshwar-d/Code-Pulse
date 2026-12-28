# 09 — Phase 3 Regression Results

## 1. Backend Full Test Suite (2 Consecutive Runs)

- **Command**: `npm test` (`vitest run --fileParallelism=false`) in `backend/`
- **Environment**: Isolated `embedded-postgres` v19.0, Windows 11 x64, Node.js `v26.15.1`

| Run | Test Files | Tests | Exit Code | Duration | Unhandled Errors | Evidence Log |
|---|---:|---:|---:|---:|---:|---|
| **Run 1** | 33 passed (33) | 160 passed (160) | `0` | 762.52s | 0 | `evidence/backend-test-run1.log` |
| **Run 2** | 33 passed (33) | 160 passed (160) | `0` | 683.65s | 0 | `evidence/backend-test-run2.log` |

### Key Phase 3 & Migration Suites Verified
- `tests/phase3_caching_and_optimization.test.ts` (4/4 passed):
  - Consolidated `GET /api/dashboard/summary` L2 cache hit/miss and scope version invalidation.
  - Single-flight request coalescing for concurrent cold-cache requests and safe recovery on fill failure.
  - Institution-scoped `/api/portal/professor/overview` and authoritative authorization checks.
  - Content-hash unchanged snapshot deduplication (`skippedUnchangedSnapshots`) and balanced retention dry-run/execution.
- `tests/postgres.integration.e2e.test.ts` (3/3 passed):
  - Verified advisory-locked execution of all 15 migrations including `015_cache_versions_and_retention`.
  - Verified `SELECT FOR UPDATE` fencing and idempotent SQLite-to-PostgreSQL migration utility.

## 2. Companion Packages & Builds

| Package | Command | Result | Exit Code |
|---|---|---|---|
| **Gateway Worker** | `npm run typecheck && npm test` | 7/7 files, 13/13 tests passed | `0` |
| **AtCoder Verifier** | `npm run build && npm test` | 4/4 files, 16/16 tests passed | `0` |
| **Frontend** | `npx tsc --noEmit && npm run build` | 2,324 modules built in 6.80s | `0` |
| **Backend** | `npm run build` (`tsc`) | Clean compilation | `0` |
