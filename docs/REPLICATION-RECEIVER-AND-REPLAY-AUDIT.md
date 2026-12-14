# Replication Receiver and Replay Audit

**Status: LOCAL CORE IMPLEMENTED; PRODUCTION INTEGRATION INCOMPLETE.**

`backend/src/db/replication-receiver.ts` now provides HMAC peer authentication,
payload limits, strict sequence checks, duplicate/conflict detection, required
handler registration, and atomic handler/checkpoint application. Focused tests
cover apply/duplicate, gaps, and unknown-event blocking.

It is not mounted as a network endpoint, has no production peer transport, and
does not yet contain handlers for every application event. Full replay remains
incomplete.
