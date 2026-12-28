# 12 — Full Regression Results (Phase 1)

| Suite / Check | Command | Exit Code | Discovered / Executed | Passed | Failed | Skipped | Unhandled Errors | Evidence |
|---|---|---|---|---:|---:|---:|---:|---|
| **Backend Build** | `npm run build` (`tsc`) | `0` | — | — | 0 | — | 0 | `evidence/builds/backend-build.log` |
| **Backend Tests (Run 2)** | `npm test` (`vitest run --fileParallelism=false`) | **`0`** | 31 files / 152 tests | **152** | 0 | 0 | **0** | `evidence/tests/backend-test-run2.log` |
| **Backend Tests (Run 3)** | `npm test` (`vitest run --fileParallelism=false`) | **`0`** | 31 files / 152 tests | **152** | 0 | 0 | **0** | `evidence/tests/backend-test-run3.log` |
| **Frontend Typecheck & Build** | `npx tsc --noEmit && npm run build` | `0` | 2323 modules | — | 0 | — | 0 | `evidence/builds/frontend-build.log` |
| **AtCoder Verifier** | `npm run build && npm test` | `0` | 4 files / 16 tests | **16** | 0 | 0 | 0 | `evidence/tests/atcoder-test.log` |
| **Gateway Worker** | `npm run typecheck` | `0` | — | — | 0 | — | 0 | `evidence/builds/gateway-tsc.log` |
| **Backend Write Audit** | `node scripts/audit-backend-writes.mjs` | `0` | 235 calls | — | 0 | — | 0 | `evidence/security/audit-backend-writes.log` |

*(Note: An earlier Run 1 experienced a transient 60s `beforeAll` hook timeout in `pg_sync_stale_and_rbac.test.ts`; subsequent consecutive Runs 2 and 3 both completed cleanly with `exit 0`, `152/152` passing tests, and `0` unhandled rejections.)*
