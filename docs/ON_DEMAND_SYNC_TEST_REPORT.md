# CodePulse — On-Demand Sync & Ownership Test Report

**Date:** 2026-12-13  
**Scope:** Local multi-process validation of event-driven outbox batching, zero idle polling, on-demand wake-up, standby idle readiness, durable retry, handler coverage, snapshot recovery, and 3-process distributed ownership fencing.

## Test Execution Summary
Command executed:
```bash
./backend/node_modules/.bin/vitest.cmd run --root backend tests/distributed_ownership.e2e.test.ts tests/on_demand_sync.e2e.test.ts tests/replication.handlers.coverage.test.ts tests/two_server_sync.e2e.test.ts tests/replication.receiver.test.ts tests/replication.migration.test.ts tests/snapshot.recovery.test.ts tests/failover.readiness.test.ts tests/database.concurrency.test.ts --fileParallelism=false
```

**Result:** **9 test files passed, 20/20 tests passed** (duration: `67.75s`).

| Test File | Passed | Duration |
|---|---|---|
| `tests/distributed_ownership.e2e.test.ts` | 1 / 1 | 4.58s |
| `tests/on_demand_sync.e2e.test.ts` | 4 / 4 | 25.51s |
| `tests/two_server_sync.e2e.test.ts` | 4 / 4 | 18.48s |
| `tests/failover.readiness.test.ts` | 2 / 2 | 0.10s |
| `tests/database.concurrency.test.ts` | 2 / 2 | 0.07s |
| `tests/replication.migration.test.ts` | 2 / 2 | 0.05s |
| `tests/replication.handlers.coverage.test.ts` | 2 / 2 | 0.05s |
| `tests/snapshot.recovery.test.ts` | 1 / 1 | 0.03s |
| `tests/replication.receiver.test.ts` | 2 / 2 | 0.01s |

## Type Checks & Frontend Build
- `tsc -p backend/tsconfig.json --noEmit`: **0 errors**
- `npm.cmd --prefix frontend run build` (`tsc && vite build`): **0 errors** (`6.21s`)
