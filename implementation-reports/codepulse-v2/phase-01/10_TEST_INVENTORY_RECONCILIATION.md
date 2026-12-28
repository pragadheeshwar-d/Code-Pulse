# 10 — Test Inventory Reconciliation

- **Active Backend Suite (`backend/vitest.config.ts`)**: 31 test files (30 existing + new `tests/phase1_security_reliability.test.ts`), plus global `tests/setup.ts` isolation guard.
- **AtCoder Verifier (`services/atcoder-verifier/`)**: 4 test files, 16 tests (`exit 0`).
- **Gateway Worker (`gateway-worker/`)**: `tsc --noEmit` (`exit 0`); `vitest` suite deferred to Phase 8 (node_modules not installed).
- **Excluded Backend Tests (12 files, 33 tests)**:
  - **Defer to Phase 8 (Two-Server)**: `active_active_v2.test.ts` (4), `two_process_shared_pg.test.ts` (1), `two_server_sync.e2e.test.ts` (1).
  - **Retire**: `primaryDiscovery.test.ts` (7), `alternation-and-hardening.test.ts` (5), `distributed_ownership.e2e.test.ts` (1), `failover.readiness.test.ts` (4), `instabox.database.test.ts` (3), `replication.*.test.ts` (6), `snapshot.recovery.test.ts` (1).
