# Ownership Context Propagation

Public authentication (`resolveAuth`/`requireAuth`) identifies an application
user. It does not identify the node allowed to write replicated state.

The internal propagation contract is:

1. A trusted controller/job integration constructs a
   `D1TrustedOwnershipProvider` with a configured node identity.
2. That integration explicitly acquires or renews a lease through the durable
   D1 authority.
3. Before a write boundary, it calls `toReplicationContext()`; the provider
   revalidates the retained lease and returns only hashed fencing metadata.
4. The context is passed directly to `withD1ReplicatedBatch` and is never
   reconstructed from HTTP input.

`requireTrustedOwnership(provider)` is an explicit opt-in middleware for an
internal route/job. It does not acquire a lease and returns 503 when authority
validation is unavailable. No public Worker route uses it yet.

Scheduled jobs currently have no trusted controller injection and therefore
remain direct-write paths. This is intentional fail-closed behavior.
