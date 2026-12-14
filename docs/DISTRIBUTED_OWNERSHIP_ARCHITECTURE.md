# Distributed Ownership Architecture

## Decision

No safe two-server automatic-failover architecture is currently deployable with
the verified InstaBox capabilities.

| Architecture | Safety | Current availability | Decision |
|---|---|---|---|
| Shared authoritative PostgreSQL | Strongest if both nodes share one durable DB and fencing transaction | PostgreSQL service and capabilities unverified | DESIGN TARGET |
| Independent SQLite + external authority | Requires real durable authority and platform fencing | Not available/verified | NOT SAFE YET |
| Independent SQLite + local leases/health checks | Split-brain possible | Locally implementable | REJECTED |

Recommended production target: shared authoritative PostgreSQL, provided the
required persistent service, private connectivity, credentials, backups, and
database-boundary fencing are available. Until verified, retain one writable
SQLite primary and one read-only standby with manual failover only.
