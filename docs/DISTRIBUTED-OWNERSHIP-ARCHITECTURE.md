# Distributed Ownership Architecture

Two independent SQLite files cannot share the `BEGIN IMMEDIATE` transaction
boundary. Local fencing is verified only when ownership and application data
share one database.

For two InstaBox machines, safe automatic promotion requires an independent
durable authority or platform-supported fencing mechanism. Two nodes do not
provide quorum, and health checks do not prove ownership safety. Until that
authority is available and tested, the architecture is one writable primary,
one read-only standby, and controlled/manual failover.
