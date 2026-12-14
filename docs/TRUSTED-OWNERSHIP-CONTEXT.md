# Trusted Ownership Context

Status: **FOUNDATION IMPLEMENTED; APPLICATION USE BLOCKED** (2026-12-12)

`worker/db/ownership-context.ts` defines a request/job-local branded context. It
contains the node identity, derived lease identity, leadership epoch, fencing
token hash, expiry, and the time at which the durable authority was checked.
Plaintext fencing tokens remain only inside `D1TrustedOwnershipProvider`'s
in-memory lease and are never serialized into the context, request, or outbox.

The provider can acquire and renew a D1 lease only when called by an internal
integration. It does not read headers, query parameters, cookies, body fields,
or user sessions as ownership proof. `getContext()` revalidates the retained
lease against `ownership_state` on every use and fails closed on expiry,
authority errors, node mismatch, epoch mismatch, or token mismatch.

This is context plumbing, not centralized Phase 3 admission. No Worker route
is wired to acquire ownership automatically, because doing so from a public
request would allow request traffic to control leadership and would create
unsafe lease churn.
