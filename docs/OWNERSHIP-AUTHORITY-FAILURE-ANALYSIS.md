# Ownership Authority Failure Analysis

The D1 authority stores one durable ownership row, monotonically increments
epochs, hashes fencing tokens, expires leases, and supports renewal. The local
SQLite authority provides analogous local primitives.

Safe behavior currently implemented: missing, expired, mismatched, or
unavailable authority validation rejects a write. Unsafe behavior deliberately
not implemented: automatic promotion, heartbeat-only promotion, quorum claims,
or treating a cached lease as valid indefinitely.

The minimum architectural change is an enforceable database-boundary fencing
mechanism that couples the authority epoch/token predicate to the application
and outbox commit, or an equivalent external fencing service supported by the
deployment platform.
