# Snapshot and Recovery Verification

**Status: LOCAL SNAPSHOT CORE IMPLEMENTED; RECOVERY WORKFLOW INCOMPLETE.**

`backend/src/db/snapshot.ts` uses SQLite's serialized database image rather than
copying a live database/WAL pair, records sequence/schema metadata and a SHA-256
checksum, and verifies integrity on read. Full interrupted-restore,
resynchronization, and promotion checkpoint workflows remain to be implemented
and tested.
