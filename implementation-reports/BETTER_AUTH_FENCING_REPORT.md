# Better Auth Fencing Report — CodePulse

- **Implementation**: `createFencedAuthPool` (`backend/src/db/postgres-fencing.ts`) wired into `resolveAuthDatabase()` (`backend/src/auth/auth.ts`).
- **Protection**: Intercepts `pool.query` and `pool.connect` mutating SQL (`INSERT`, `UPDATE`, `DELETE`, etc.) and enforces `SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE` inside the same transaction. Resets per-client transaction flags on `release()` to prevent pool context leakage.
- **Verification**: `backend/tests/better_auth_fencing.test.ts` (**2/2 PASS**) proves stale-primary (`Epoch 1` after transfer to `Epoch 2`) and `standby` Better Auth mutations are rejected at the PostgreSQL boundary.
