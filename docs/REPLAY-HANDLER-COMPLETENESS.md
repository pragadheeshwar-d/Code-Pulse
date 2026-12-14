# Replay Handler Completeness

Status: **INCOMPLETE**.

The receiver requires an explicit handler for every `entityType` and blocks
checkpoint advancement for unknown types. The current transport is mounted with
an empty registry intentionally, which is fail-closed.

The next migration must produce a registry from the complete direct-write and
outbox inventory, with versioned payload schemas and deterministic handlers.
No completeness percentage is reported while the mutation denominator remains
open.
