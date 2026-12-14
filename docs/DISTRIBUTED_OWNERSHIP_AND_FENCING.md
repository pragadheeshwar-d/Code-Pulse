# CodePulse — Distributed Ownership and Fencing

## Single-Writer Architecture
- **Server A (`codepulse`, `m_agre7msxrcxknqzzduw3xatolm`):** Primary writer (`NODE_ROLE=primary`).
- **Server B (`codepulse1`, `m_agrggxims3std4aztn4zclmmly`):** Read-only standby (`NODE_ROLE=standby`), rejecting all mutating `/api/*` requests with `503 STANDBY_READ_ONLY`.

## Independent Durable Ownership Authority (`backend/src/db/ownership-authority.ts`)
Because two independent SQLite databases cannot share an atomic transaction boundary, CodePulse now supports an independent external Ownership Authority (`OWNERSHIP_AUTHORITY_URL`, `OWNERSHIP_AUTHORITY_SECRET`) backed by its own SQLite database (`authority_ownership` table):
- **Monotonic Epochs & Fencing Tokens:** `/authority/acquire` and `/authority/transfer` increment `leadershipEpoch` inside `BEGIN IMMEDIATE` and store SHA-256 hashes of `fencingToken`.
- **Write Admission & Commit-Boundary Validation:** `writeAdmissionMiddleware` and `withFencedWriteTransaction()` validate `{ nodeId, leadershipEpoch, fencingToken }` against `OWNERSHIP_AUTHORITY_URL/authority/validate` AND local `assertWriteAuthority(db)`.
- **Uncertain Ownership Safety:** If `OWNERSHIP_AUTHORITY_URL` is unreachable, times out, or returns 5xx (network partition or authority outage), **both servers reject writes** with `503 WRITE_AUTHORITY_UNCERTAIN`.
- **Stale-Primary Rejection:** If `leadershipEpoch` or `fencingToken` is superseded, writes are rejected with `503 FENCED_WRITE_REJECTED`.

## Automatic Failover Policy
Automatic failover remains **disabled** (`ALLOW_AUTOMATIC_FAILOVER !== 'true'`) until a dedicated Ownership Authority instance is provisioned on InstaBox and `OWNERSHIP_AUTHORITY_URL` + `OWNERSHIP_AUTHORITY_SECRET` are configured on both servers.
