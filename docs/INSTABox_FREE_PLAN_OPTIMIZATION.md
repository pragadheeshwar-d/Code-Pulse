# CodePulse — InstaBox Free-Plan Optimization

## Read-Only Live Machine Verification (`instabox get`)
- **`codepulse` (`m_agre7msxrcxknqzzduw3xatolm`):** `state: "running"`, `orgId: "org_80d831e0a60d42099446bc5caab72f95"`, `free: true`, `maxRunMinutes: 120`, `autoSuspendAfterSeconds: 1800`, `storage.persistent: true` (`/data`), `runtime.processesPreserved: true`.
- **`codepulse1` (`m_agrggxims3std4aztn4zclmmly`):** Belongs to `org_664b1aa5201c427d99b89dad20846af8` (returned `not_found` under `org_80d831e0a60d42099446bc5caab72f95`). Cross-org `instabox wake` requires `INSTABOX_API_KEY` scoped to `org_664b1aa5201c427d99b89dad20846af8`.

## Optimizations Applied
1. **Zero Idle Polling:** `ReplicationSyncManager` never pings Server B when `pendingEventCount === 0`.
2. **Event Batching:** Rapid mutations coalesce into a single wake-up and `POST /internal/replication/events/batch` request.
3. **Cooldown Preservation:** When Server B is in cooldown or unreachable, pending events stay durable in `replication_outbox` on Server A without blocking user requests.
4. **Standby Idle Readiness:** Server B tracks `activeReplicationTransactions` and `unappliedBatchCount` via `GET /health/standby` before entering InstaBox's 30-minute idle auto-suspend.

## Reproducible Wake-Up & Suspension Latency Procedure (Requires Explicit Authorization)
1. Confirm `codepulse1` is in `suspended` state via `instabox get m_agrggxims3std4aztn4zclmmly --json` (ensure `cooldownUntil` is null/past).
2. Measure wake latency: record `t0`, run `instabox wake m_agrggxims3std4aztn4zclmmly`, then poll `GET https://5000-agrggxims3std4aztn4zclmmly.instabox.tech/health/standby` until HTTP 200 (`t1 - t0`).
3. Trigger a single replicated write on `codepulse` and measure `t2` when `GET /health/standby` on `codepulse1` reports `replicationLag === 0` (`t2 - t1`).
4. Verify `GET /health/standby` transitions to `standbyState: "idle_ready_for_suspend"` after `STANDBY_IDLE_TIMEOUT_SECONDS`.
5. Measure suspension via `instabox suspend m_agrggxims3std4aztn4zclmmly` (or wait 30m for auto-suspend) and confirm `state: "suspended"` with `instabox get`.
