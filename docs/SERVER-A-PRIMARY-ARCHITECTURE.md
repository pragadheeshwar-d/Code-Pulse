# Server A Primary Architecture

Server A runs the Node.js backend, serves the built frontend when
`SERVE_FRONTEND=true`, owns the writable SQLite file under persistent storage,
and emits transactional outbox events.

Production writes require a durable ownership record when `NODE_ENV=production`
or `WRITE_AUTHORITY_REQUIRED=true`. The record identifies node, epoch, hashed
fencing token, and expiry. Missing or stale authority fails closed.

The current guard is a pre-transaction admission check. It does not yet prove
stale-owner rejection at SQLite commit time; automatic promotion remains
disabled until that race is solved.
