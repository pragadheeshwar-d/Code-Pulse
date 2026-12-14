# Database-Boundary Fencing Verification

Status: **BLOCKED / NOT VERIFIED**.

The Worker provider revalidates the durable D1 lease and supplies node, epoch,
and fencing-token-hash metadata. `withD1ReplicatedBatch` atomically batches
application statements with the outbox insert, but the authority validation is
performed before that batch. The current implementation has no single D1
transaction predicate or platform fence that makes the lease state and the
application commit one indivisible operation.

Required race test remains unresolved:

1. A validates ownership.
2. A starts a mutation.
3. B acquires a newer epoch.
4. A commits.
5. A must be rejected at commit.

Until D1 can enforce step 5, promotion must fail closed. Middleware or a
pre-request check is insufficient evidence.
