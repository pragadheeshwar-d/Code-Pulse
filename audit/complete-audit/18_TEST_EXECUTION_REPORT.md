# 18 — Test Execution Report

## 1. Executed Commands & Results

| Package / Suite | Command | Exit Code | Discovered / Executed | Passed | Failed | Errors | Duration | Evidence Log |
|---|---|---:|---:|---:|---:|---:|---|---|
| **Backend Build** | `npm run build` (`tsc`) | `0` | — | — | — | 0 | — | [backend-build.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/backend-build.log) |
| **Backend Tests** | `npm test` (`vitest run --fileParallelism=false`) | **`1`** | 30 files / 148 tests (12 files excluded) | 148 | 0 | **1 unhandled rejection** | 206.36s | [backend-test.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/backend-test.log) |
| **Frontend Typecheck & Build** | `npx tsc --noEmit && npm run build` | `0` | 2322 modules | — | — | 0 | 83.50s | [frontend-build.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/frontend-build.log) |
| **AtCoder Verifier** | `npm run build && npm test` | `0` | 4 files / 16 tests | 16 | 0 | 0 | 17.99s | [atcoder-verifier-test.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/atcoder-verifier-test.log) |
| **Gateway Worker** | `npm run typecheck && npm test` | `0` / **`1`** | Typecheck OK; `vitest` not installed | — | — | **BLOCKED** | — | [gateway-test.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/gateway-test.log) |
| **Memory Node** | `npm run build && npm test` | **`1`** / **`1`** | `tsc`/`vitest` not installed | — | — | **BLOCKED** | — | [memory-node-test.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/test-results/memory-node-test.log) |
| **Audit Script** | `node scripts/audit-backend-writes.mjs` | **`1`** | `spawnSync rg ENOENT` | — | — | **BLOCKED** | — | [audit-backend-writes.log](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/audit/complete-audit/evidence/logs/audit-backend-writes.log) |

## 2. Historical Test Count Reconciliation

- **Previous Claim**: `REGRESSION_TEST_INVENTORY_RECONCILIATION.md` reported 28 active files (142 tests) + 12 excluded files (33 tests) = 175 total backend tests, and 16+ auxiliary tests.
- **Current Observation**: `backend/vitest.config.ts` excludes 12 retired test files (`active_active_v2`, `alternation-and-hardening`, `distributed_ownership`, `failover.readiness`, `instabox.database`, `primaryDiscovery`, `two_process_shared_pg`, `two_server_sync`, `replication.*`, `snapshot.recovery`). The 30 active files contain **148 tests**, all 148 assertions passed, **but Vitest exited with code `1`** due to an unhandled rejection in `SyncJobService.updatePlatformStatus` (`Cannot use a pool after calling end on the pool`) originating in `tests/single_backend_architecture.test.ts`.
- **Test Isolation Defect**: `tests/settings.test.ts` triggered real outbound HTTP requests to `api.brevo.com` (returning 401) because `.env` `BREVO_API_KEY` was loaded during `NODE_ENV=test`.
