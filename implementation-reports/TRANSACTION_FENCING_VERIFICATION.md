# Transaction Fencing Verification — CodePulse

- **Mechanism**: `withAuthoritativeTransaction` -> `withPostgresFencedTransaction` (`backend/src/db/postgres-fencing.ts:172-259`).
- **Protocol**: `BEGIN` -> `SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE` -> verify `holder_node_id`, `leadership_epoch`, `fencing_token_hash`, `lease_expires_at > NOW()` -> execute application mutation -> insert `replication_outbox` -> `COMMIT`.
- **Verified Tests**:
  - `tests/postgres.integration.e2e.test.ts`
  - `tests/postgres.lease_renewal.test.ts`
  - `tests/two_process_shared_pg.test.ts`
  - `tests/two_server_sync.e2e.test.ts`
  - `tests/adversarial_write_safety.test.ts`
- **Gap**: Better Auth internal mutations rely on `writeAdmissionMiddleware` rather than `withPostgresFencedTransaction`.
