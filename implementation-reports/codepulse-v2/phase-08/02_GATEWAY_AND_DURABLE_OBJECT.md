# Phase 8 — Gateway Worker, Durable Object Coordinator & Lifecycle State Machine

## Implemented Changes

1. **Lifecycle State Machine & Types** (`gateway-worker/src/types.ts`):
   - Explicit 10-state `ServerStatus`: `UNKNOWN`, `OFFLINE`, `STARTING`, `WARMING`, `READY`, `ACTIVE`, `DRAINING`, `STANDBY`, `COOLDOWN`, `UNHEALTHY`.
   - `TransitionStage` and `ActiveTransitionState` for persistent multi-step transition tracking.
   - Coordinator state fields: `rotationPaused`, `sharedDbDegraded`, `rotationEnabled`, `failoverEnabled`, `serverLifecycleMode`, `lifecycleApiUrl`, `lifecycleApiToken`.

2. **Provider Lifecycle Adapter** (`gateway-worker/src/lifecycle-adapter.ts`):
   - `ProviderLifecycleAdapter` interface with `ManualLifecycleAdapter` (safe default), `HttpLifecycleAdapter`, and deterministic `FakeLifecycleAdapter` for isolated tests.

3. **Safe Default Configuration** (`gateway-worker/src/config.ts`, `gateway-worker/wrangler.toml`):
   - `ROTATION_ENABLED = "false"`
   - `FAILOVER_ENABLED = "false"`
   - `SERVER_LIFECYCLE_MODE = "manual"`

4. **Readiness & Shared DB Classification** (`gateway-worker/src/health-check.ts`):
   - `checkServerReadiness` parses `dbConnected`, `nodeId`, `draining` from `/health/ready` and distinguishes `DB_UNAVAILABLE` from `SERVER_DRAINING`.

5. **Coordinator & Operations Endpoints** (`gateway-worker/src/coordinator.ts`, `gateway-worker/src/index.ts`):
   - Integrated `ProviderLifecycleAdapter` into rotation and failover flows.
   - Added `recoverInterruptedTransition()` for crash recovery of `activeTransition`.
   - Added `sharedDbDegraded` protection against A→B→A flapping when both servers report DB unavailability.
   - Added `setRotationPaused()` and `/_ops/rotation/pause`, `/_ops/rotation/resume`, `/_ops/capabilities`.

## Verification

- `gateway-worker`: `npm run typecheck` (`tsc --noEmit`) — **PASS** (`exit 0`).
- `gateway-worker`: `npm test` — **8 test files passed (8), 16 tests passed (16)** (`568ms`, `exit 0`), including `tests/phase8_lifecycle_and_recovery.test.ts` (3 tests).
- `gateway-worker`: `npm audit --audit-level=high` — **0 vulnerabilities**.
