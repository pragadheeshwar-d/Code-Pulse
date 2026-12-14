# D1 Fencing Atomicity Analysis

Status: **INCOMPLETE / BLOCKED**.

The current adapter performs one D1 `batch()` containing application statements
and an outbox insert. The new context provider performs a durable authority
read immediately before that batch. D1 does not provide a transaction spanning
the authority validation and the application batch in the current design.

Therefore this race remains possible:

1. Node A validates epoch/token.
2. Node B acquires a later epoch.
3. Node A's application batch commits.

The provider and adapter correctly reject missing or stale metadata, but they
do not prove stale-owner rejection at the database commit boundary. The system
must not claim split-brain safety, active-active operation, or automatic
promotion until the authority and mutation can be coordinated atomically (or a
single D1 transaction contains an enforceable epoch/token predicate).

Local context validation can be tested independently; it does not close this
architectural race.
