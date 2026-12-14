# Recovery Failure Scenarios

The snapshot implementation records a persistent recovery marker before restore
and removes it only after atomic replacement. A failed or terminated restore
leaves the marker and must block promotion until validation or a fresh restore
completes.

Still requiring integration tests: process termination during restore, replay
interruption, missing event recovery, corrupted snapshot recovery, and refusal
to replace newer authoritative data with an older snapshot.

`npm run backup:sqlite` creates a serialized SQLite image with a checksum and
replication sequence metadata. It must be run against a persistent local copy;
it is not a production backup operation.
