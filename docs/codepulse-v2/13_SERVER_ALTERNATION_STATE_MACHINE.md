# 13 — Server Alternation State Machine

## 1. Lifecycle States

```mermaid
stateDiagram-v2
  [*] --> STOPPED
  STOPPED --> STARTING : Wake / Deploy
  STARTING --> WARMING : Process Booted
  WARMING --> READY : /health/ready == 200 (DB + Schema OK)
  READY --> ACTIVE : Router Switches Traffic
  ACTIVE --> DRAINING : Planned Rotation / Shutdown
  DRAINING --> COOLDOWN : In-Flight Reqs & Sync Jobs Drained, Pool Closed
  COOLDOWN --> STOPPED : Cooldown Complete
  ACTIVE --> UNHEALTHY : N Consecutive Health Failures
  UNHEALTHY --> FAILED : Failover Triggered to Standby
  FAILED --> STOPPED : Reset / Manual Recovery
```

## 2. Planned vs. Unexpected Failover Rules
- **Planned Alternation**: Standby wakes -> passes `/health/ready` (DB + schema check) -> Active stops claiming new sync jobs -> Router atomically switches new traffic to Standby -> Old Active drains requests & sync jobs -> closes `pg.Pool` -> enters `COOLDOWN`/`STOPPED`.
- **Unexpected Failure**: Router detects 2 consecutive failures (`FAILURE_THRESHOLD=2`), fences failed server, routes idempotent `GET`/`HEAD`/`OPTIONS` (or `X-Idempotency-Key` mutations) to Standby. **Never** auto-retry non-idempotent `POST` without an idempotency key.
- **Anti-Oscillation**: Minimum cooldown TTL (`COOLDOWN_TTL_SECONDS=600`) and epoch/generation counter prevent rapid flapping.
- **InstaBox Quota Caveat**: A 7-hour rotation (`25200s`) is a **proposed default** from `wrangler.toml`, NOT a verified InstaBox provider guarantee. Continuous 24/7 availability cannot be promised until InstaBox runtime quotas, sleep/wake APIs, and daily limits are verified.
