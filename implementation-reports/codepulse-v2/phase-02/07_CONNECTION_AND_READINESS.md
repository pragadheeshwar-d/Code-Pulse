# 07 — Connection Lifecycle and Readiness

- **Connection Pool (`backend/src/db/adapter/postgres.adapter.ts`)**:
  - Increased default `PG_CONNECT_TIMEOUT_MS` from `5_000` to `10_000` ms for Neon cold-start tolerance (configurable via env).
  - Preserved `PG_POOL_MAX` (`10` default, configurable to `5` per server), `idleTimeoutMillis: 30_000`, `statement_timeout: 10_000`, and `isConnected()` shutdown guard.
- **Health & Readiness (`backend/src/app.ts`)**:
  - `/health/live` executes zero DB queries (`200 OK`, `deploymentMode: 'active-standby'`).
  - `/health/ready` checks draining state, DB `SELECT 1`, and caches `verifyRequiredSchema()` for `30_000` ms to avoid hitting `information_schema.tables` on every probe.
