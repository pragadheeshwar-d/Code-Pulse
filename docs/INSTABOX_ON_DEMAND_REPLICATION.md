# CodePulse — InstaBox On-Demand Replication

## Overview
CodePulse uses an event-driven transactional outbox on **Server A (`codepulse`, `m_agre7msxrcxknqzzduw3xatolm`)** and an on-demand wake + auto-suspend standby on **Server B (`codepulse1`, `m_agrggxims3std4aztn4zclmmly`)**.

## Event-Driven Outbox Flow
```text
IF pendingEventCount == 0:
    DO_NOT_WAKE_SERVER_B
    DO_NOT_POLL_SERVER_B
    KEEP_OUTBOX_READY

IF pendingEventCount > 0:
    START_OR_SCHEDULE_SYNC_ATTEMPT (debounced 50ms for batching)
    WAKE_SERVER_B_IF_NEEDED (StandbyLifecycleManager.ensureStandbyAwake)
    PUSH_PENDING_EVENTS (POST /internal/replication/events/batch)
    WAIT_FOR_SIGNED_ACKNOWLEDGEMENT
```

## Wake-Up Drivers (`STANDBY_WAKE_MODE`)
Verified against `instabox` CLI (`0.8.649`):
- `instabox-cli`: Uses `instabox get <machineId> --json` (respecting `cooldownUntil`) and `instabox wake <machineId>` (which wakes auto-suspended sandboxes in up to 45s; manually paused/stopped sandboxes require `instabox resume`).
- `webhook`: Calls `STANDBY_WAKE_URL` (used for custom orchestrators and automated integration tests).
- `direct` (default): Probes `GET <peerUrl>/health/standby`, which wakes published InstaBox HTTP ports on incoming traffic.
