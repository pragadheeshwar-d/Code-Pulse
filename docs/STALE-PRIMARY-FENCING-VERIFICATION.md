# Stale Primary Fencing Verification

Status: **PARTIALLY VERIFIED**.

The local shared-SQLite path now performs ownership validation after
`BEGIN IMMEDIATE`, and ownership transitions use the same serialized writer
lock. Focused tests cover stale epochs, expired leases, missing authority, and
rollback of rejected mutations.

The guarantee does not extend across separate SQLite files on two machines.
An independent/shared durable authority or platform-supported fencing mechanism
is still required before automatic promotion. Automatic failover remains
disabled.
