# Database Engine Decision

Decision for the initial two-server InstaBox plan: **SQLite primary/standby**.

Reasons:

- The backend already uses `node:sqlite` and SQLite schema migrations.
- WAL, foreign keys, busy timeout, and transactional outbox support already
  exist.
- No PostgreSQL adapter or operational PostgreSQL service is present in the
  repository.
- A PostgreSQL choice would add a major migration and service-management
  dependency before the existing application is complete.

This decision does not claim that SQLite alone provides automatic failover.
Replication, supported snapshots, durable ownership, and stale-primary fencing
must be implemented and tested separately. Until then, failover is controlled
and manual.
