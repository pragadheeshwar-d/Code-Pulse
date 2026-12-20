# Two-Server Integration Report — CodePulse

- **Verified Suites**:
  - `tests/two_process_shared_pg.test.ts` (`PASS`)
  - `tests/two_server_sync.e2e.test.ts` (`PASS`)
  - `tests/distributed_ownership.e2e.test.ts` (`PASS`)
  - `tests/better_auth_fencing.test.ts` (`PASS`)
- **Outcomes**: Single valid ownership acquisition, monotonic epoch progression, stale-primary rejection on both app mutations and Better Auth mutations, standby `503` rejection, and idle-aware renewal pause/resume verified.
