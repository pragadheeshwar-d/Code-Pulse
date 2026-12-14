# CodePulse — Final Pre-Deployment Safety Audit

**Date:** 2026-12-13  
**Verdict:** `NOT READY — TECHNICAL BLOCKERS REMAIN`

## A. Commit-Boundary Fencing Audit
Inspected `backend/src/db/ownership-authority.ts`, `backend/src/middleware/write-admission.middleware.ts`, and `backend/src/db/replication.ts`, and executed `backend/tests/commit_boundary_fencing.audit.test.ts`.

### Deterministic Race Evidence (`commit_boundary_fencing.audit.test.ts`)
1. Server A acquired Epoch 1 (`tok-a-1`) on the external Ownership Authority and passed `validateExternalOwnershipAuthority('codepulse', 1, 'tok-a-1')` (simulating `writeAdmissionMiddleware`).
2. Server B acquired Epoch 2 (`tok-b-2`) via `/authority/transfer` before Server A committed.
3. Server A called `withReplicatedTransaction()` (the synchronous wrapper used by all existing route/service mutations) and **committed `race-1` to its local SQLite database after losing external authority**, because `withReplicatedTransaction()` only checks local `ownership_state` (`assertWriteAuthority(db)`), not `OWNERSHIP_AUTHORITY_URL`.
4. Furthermore, `withFencedWriteTransaction()` calls `validateExternalOwnershipAuthority()` *before* `withReplicatedTransaction()` begins (`BEGIN IMMEDIATE`), rather than atomically at the SQLite commit boundary.
5. **Authority Partition & Restart:** When the Ownership Authority is unreachable (`OWNERSHIP_AUTHORITY_URL` stopped), `withFencedWriteTransaction()` and `writeAdmissionMiddleware` fail closed with `503 WRITE_AUTHORITY_UNCERTAIN`; restarting the Authority preserves `leadershipEpoch: 1` on disk without rollback.

**Classification:** **Unresolved safety issue (Blocker).** Pre-transaction validation does not provide atomic commit-boundary fencing across independent SQLite databases.

## B. Ownership Authority Deployment Design
- **Hosting:** Independent 3rd InstaBox micro-VM (or dedicated persistent service) running `createOwnershipAuthorityApp(dbPath, authoritySecret)` behind InstaBox managed HTTPS/TLS.
- **Persistent Storage & Restart Recovery:** Store `authority_ownership` in `/data/codepulse-authority/authority.sqlite` (persistent `/data` volume, WAL mode). On restart or snapshot restore, `leadership_epoch` is persisted in `authority_ownership` and increments monotonically (`current + 1`); restoring an older backup would violate monotonicity unless backups are taken atomically with epoch-floor enforcement.
- **Authentication & Fail-Closed:** All mutating authority endpoints require `X-CodePulse-Authority-Timestamp` (`±5m` replay window) and HMAC-SHA256 `X-CodePulse-Authority-Auth` (`OWNERSHIP_AUTHORITY_SECRET`). When the authority is unreachable, both `codepulse` and `codepulse1` fail closed (`503 WRITE_AUTHORITY_UNCERTAIN` / `503 STANDBY_READ_ONLY`).

## C. InstaBox Organization Access Audit (Read-Only)
Inspected `instabox keys create --help` and `instabox workspace --help`:
- InstaBox supports workspace/org-scoped API keys via `instabox keys create --org <org-id> --scope machines:read,machines:write` passed as `INSTABOX_API_KEY=ibk_...`.
- `codepulse` (`m_agre7msxrcxknqzzduw3xatolm`) is in `org_80d831e0a60d42099446bc5caab72f95`; `codepulse1` (`m_agrggxims3std4aztn4zclmmly`) is in `org_664b1aa5201c427d99b89dad20846af8`.
- Required credentials (by variable name only): `INSTABOX_API_KEY` (for `codepulse1`'s org when using `STANDBY_WAKE_MODE=instabox-cli`), `OWNERSHIP_AUTHORITY_URL`, `OWNERSHIP_AUTHORITY_SECRET`, `REPLICATION_PEER_SECRET`, `REPLICATION_FENCING_TOKEN`.

## D. Final Validation Results
- `tsc -p backend/tsconfig.json --noEmit`: **0 errors**
- `npm.cmd --prefix frontend run build`: **0 errors** (`7.25s`)
- `vitest run --root backend` (10 replication, ownership, coverage, snapshot, and audit suites): **10/10 files passed, 22/22 tests passed** (`74.55s`)

## Exact Next Authorized Actions
1. Move external Ownership Authority validation inside the transaction commit path (or migrate the authoritative write store to a single shared transactional database such as PostgreSQL on InstaBox) so stale primaries cannot commit after pre-check.
2. Provision the independent Ownership Authority service on InstaBox `/data` and configure `OWNERSHIP_AUTHORITY_URL` + `OWNERSHIP_AUTHORITY_SECRET` on both servers.
3. Provide an org-scoped `INSTABOX_API_KEY` for `codepulse1` (`org_664b1aa5201c427d99b89dad20846af8`) if using `STANDBY_WAKE_MODE=instabox-cli`.
