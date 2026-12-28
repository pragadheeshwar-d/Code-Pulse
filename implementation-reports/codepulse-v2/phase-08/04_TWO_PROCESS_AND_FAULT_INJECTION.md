# Phase 8 — Independent Two-Process Alternation, Idempotency & Fault-Injection Results

## Test Suite

- **File**: `backend/tests/phase8_two_server_alternation.test.ts`
- **Execution**: `npx vitest run tests/phase8_two_server_alternation.test.ts`
- **Result**: **3 passed (3)** (`14.10s`, `exit 0`).
- **Process Topology**: Two independent OS backend child processes (`codepulse` on port `5261`, `codepulse1` on port `5262`) sharing an isolated embedded PostgreSQL database.

## Verified Scenarios

1. **Readiness & Origin Protection**:
   - Both servers report distinct `nodeId` (`codepulse`, `codepulse1`) and `dbConnected: true` on `/health/ready`.
   - Direct unsigned origin requests are rejected with `403`.
   - Authenticated `POST /_internal/quiesce` succeeds cleanly.

2. **A → B → A Rotation & Cross-Server Session/Idempotency Continuity**:
   - Authenticated session created on Server A remains valid after rotation to Server B and back to Server A.
   - `X-Idempotency-Key` replay across servers creates only `1` goal record.

3. **Active-Process Termination Failover & Dual-Down Behavior**:
   - Terminating the active OS process triggers failover to the standby process.
   - When both servers are down, requests return `503`.
