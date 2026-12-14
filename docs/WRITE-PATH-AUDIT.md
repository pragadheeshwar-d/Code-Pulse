# SQLite Write-Path Audit

The fenced replication helper now validates ownership inside its transaction.
Existing paths that call `withReplicatedTransaction` inherit this check when
production authority is required.

Direct writes still exist in legacy and background paths, including some
authentication/session, synchronization, maintenance, and scheduled operations.
They are not marked fully fenced by this change and must be migrated before
automatic failover is considered.
