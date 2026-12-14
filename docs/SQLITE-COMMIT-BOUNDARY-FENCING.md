# SQLite Commit-Boundary Fencing

Status: **VERIFIED for a shared SQLite authority; not distributed fencing**.

The fenced mutation path uses `BEGIN IMMEDIATE`, reads ownership inside the
transaction, validates node/epoch/token/expiry, runs application work, writes
the outbox, updates the sequence, and commits atomically. Any failure rolls
back all changes.

Ownership acquisition uses the same SQLite writer lock. If a mutation obtains
the lock first, ownership transition waits. If the transition commits first,
the old mutation waits, sees the newer epoch, and rolls back.

This applies only when ownership and application data share one SQLite database.
It does not fence two independent SQLite files on separate machines. Automatic
failover remains disabled.
