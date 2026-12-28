# 07 — Connection and Compute Efficiency

- **Zero-DB Liveness**: `/health/live` executes `0` PostgreSQL queries (verified in `phase3_caching_and_optimization.test.ts`).
- **Readiness**: `/health/ready` caches `verifyRequiredSchema()` for 30s while still checking draining state and `SELECT 1`.
- **Pool Tuning**: `PG_CONNECT_TIMEOUT_MS` default `10000` ms, `PG_POOL_MAX` configurable per server (`5` recommended per server across 2 servers).
