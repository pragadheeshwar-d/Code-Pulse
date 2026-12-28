# Regression Test Inventory & Reconciliation

## Summary
- **Active Backend Test Suite (`backend/vitest.config.ts`)**: **28 test files, 142 tests — ALL PASSING (verified across 2 consecutive runs, 145.14s)**.
- **Retired / Excluded Test Files**: **12 test files (33 tests)** excluded solely because they test permanently cancelled Cloudflare Workers, multi-server active-active/active-passive failover, `AlternationController` server rotation, frontend multi-node `primaryDiscovery`, or SQLite-to-SQLite replication.
- **New Single-Backend & Phase 3 Closure Coverage Added**: **4 new test files (15 tests)**:
  - `tests/single_backend_architecture.test.ts` (3 tests)
  - `tests/better_auth_postgres_init.test.ts` (4 tests)
  - `tests/pg_sync_stale_and_rbac.test.ts` (3 tests)
  - `tests/phase3_closure_suite.test.ts` (5 tests)

## Reconciliation Table for Excluded Files

| Previous Test File | Test Count | Current Status | Reason for Exclusion | Justified? | Replacement Coverage |
|---|---:|---|---|---|---|
| `tests/active_active_v2.test.ts` | 4 | Excluded | Tests 3 active-active servers (`A/B/C`) + `gateway-worker` Cloudflare routing | Yes | `single_backend_architecture.test.ts`, `pg_sync_stale_and_rbac.test.ts` (job dedup + lease recovery) |
| `tests/alternation-and-hardening.test.ts` | 5 | Excluded | Tests `AlternationController` A/B server rotation | Yes | N/A (single InstaBox backend) |
| `tests/distributed_ownership.e2e.test.ts` | 1 | Excluded | Tests multi-server distributed ownership authority | Yes | N/A (single InstaBox backend) |
| `tests/failover.readiness.test.ts` | 4 | Excluded | Tests `NODE_ROLE=backup` & Turso replica failover readiness | Yes | `single_backend_architecture.test.ts` |
| `tests/instabox.database.test.ts` | 3 | Excluded | Tests `NODE_ROLE=standby` SQLite role/ownership boundaries | Yes | `single_backend_architecture.test.ts` |
| `tests/primaryDiscovery.test.ts` | 7 | Excluded | Tests retired `frontend/src/services/primaryDiscovery.ts` | Yes | Direct `VITE_API_BASE_URL` in `api.ts` & `auth-client.ts` |
| `tests/two_process_shared_pg.test.ts` | 1 | Excluded | Tests two-process primary/standby PG fencing | Yes | `pg_sync_stale_and_rbac.test.ts` (independent pool stale-claim rejection) |
| `tests/two_server_sync.e2e.test.ts` | 1 | Excluded | Tests Server A primary / Server B standby failover | Yes | `pg_sync_stale_and_rbac.test.ts` |
| `tests/replication.handlers.coverage.test.ts` | 2 | Excluded | Tests SQLite-to-SQLite replication replay handlers | Yes | Neon PostgreSQL centralized DB |
| `tests/replication.migration.test.ts` | 2 | Excluded | Tests SQLite-to-SQLite replication outbox migration | Yes | `postgres.integration.e2e.test.ts` |
| `tests/replication.receiver.test.ts` | 2 | Excluded | Tests `/internal/replication` HTTP receiver | Yes | Endpoint removed from `app.ts` |
| `tests/snapshot.recovery.test.ts` | 1 | Excluded | Tests SQLite snapshot recovery markers | Yes | Neon PostgreSQL transactions |
