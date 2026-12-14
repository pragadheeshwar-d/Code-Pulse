# Ownership Transition Atomicity

`acquireOwnershipLease()` and fenced application transactions use the same
SQLite `BEGIN IMMEDIATE` writer lock and the same `ownership_state` row.

- Mutation lock first: transition waits until the mutation completes.
- Transition lock first: the old mutation waits, reads the newer row, and
  rolls back as stale.

This prevents an old transaction from committing after a completed transition
on the same database. It does not provide distributed transactions across two
InstaBox machines or independent SQLite copies.
