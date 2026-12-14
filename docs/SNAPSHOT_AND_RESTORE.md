# CodePulse — Snapshot and Restore

## Snapshot Creation (`createSqliteSnapshot`)
Implemented in `backend/src/db/snapshot.ts`:
- Serializes a consistent SQLite image using `DatabaseSync.serialize()`.
- Computes SHA-256 checksum over the serialized image.
- Records `SnapshotMetadata`:
  - `schemaVersion`
  - `leadershipEpoch`
  - `appliedSequence`
  - `stateChecksum`
  - `createdAt`
  - `sha256`
- Writes `.tmp` files first and atomically renames to the target snapshot and metadata paths.

## Authenticated Resumable Transfer
- `GET /internal/replication/snapshot/metadata` returns `SnapshotMetadata`.
- `GET /internal/replication/snapshot` supports `Range: bytes=<offset>-` (`206 Partial Content`) so interrupted transfers resume from the `.part` file offset without restarting from zero.

## Verification & Safe Restore (`verifySqliteSnapshot`, `restoreSqliteSnapshot`)
1. Writes `<targetPath>.recovery.json` marker before touching the target database.
2. Verifies SHA-256 checksum against `metadata.sha256` (`SNAPSHOT_CHECKSUM_MISMATCH` on corruption).
3. Runs `PRAGMA integrity_check` on the snapshot image (`SNAPSHOT_INTEGRITY_FAILED` on corruption).
4. Checks existing target database `leadership_epoch` and `applied_sequence`; rejects older snapshots with `SNAPSHOT_STALE_REJECTED`.
5. Writes `<targetPath>.restore.tmp`, atomically renames to `<targetPath>`, and removes `<targetPath>.recovery.json` only after success.
