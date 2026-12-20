# Distributed Failover Test Report — CodePulse

- **Test Suites**:
  - `tests/two_process_shared_pg.test.ts` (2 independent Node processes sharing embedded PostgreSQL)
  - `tests/two_server_sync.e2e.test.ts` (2 independent server processes sharing PostgreSQL)
  - `tests/postgres.lease_renewal.test.ts` (lease renewal, expiry rejection, transfer rejection, disconnect fail-closed)
  - `tests/distributed_ownership.e2e.test.ts` (3-process fencing & partition safety)
- **Verified**: Stale-primary writes rejected, standby writes rejected (`503`), lease expiry blocks mutations, epoch increment invalidates old primary.
- **Not Verified in Prod**: Live InstaBox machine stop/start failover (`BLOCKED` on external InstaBox APIs).
