# CodePulse Production Deployment Runbook

This runbook is preparatory only. It was not executed.

## Gates

1. Complete Worker/D1 outbox migration and focused local tests.
2. Prove database-boundary fencing.
3. Complete authenticated replay, snapshots, reverse replication, and local
   failover simulation.
4. Perform read-only InstaBox inspection.
5. Obtain explicit approvals for credentials, database changes, machine
   lifecycle, and public ports.

## Planned order

1. Record backups and checksums.
2. Validate environment variable names and secret injection without logging
   values.
3. Apply schema changes in the approved order.
4. Initialize replication and ownership state.
5. Deploy backend/Worker and frontend artifacts to the approved targets.
6. Run health, authentication, mutation, replication, and persistence checks.
7. Transition traffic only after readiness and rollback checks pass.
8. Monitor replication lag, authority state, errors, storage, and recovery.

## Rollback

Stop traffic transition, preserve logs and database files, fence the attempted
writer, restore only from a verified supported snapshot, validate checksums and
sequence positions, and return traffic to the last verified owner. Never copy a
live SQLite database/WAL as an improvised snapshot.

Required external approvals are separate: GitHub, Cloudflare, production
database, InstaBox lifecycle, and public endpoint/port authorization.
