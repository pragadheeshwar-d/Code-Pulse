# Direct Database Write Audit

Audit basis: `rg` over `backend/src` for `.run(`, `.exec(`, `.batch(`, and
transaction helpers.

## Protected boundary

`withReplicatedTransaction()` now performs ownership validation after
`BEGIN IMMEDIATE` when production authority is required. Existing routes that
call this helper receive in-transaction validation and outbox atomicity.

## Remaining bypass classes

- Authentication and session mutations not all wrapped by the helper.
- Settings bootstrap and some multi-statement account operations.
- Synchronization and catalog background writes.
- Maintenance and scheduled job writes.
- Administrative and institutional service writes.
- Any direct `db.prepare(...).run()` path not nested in the helper.

These paths remain blockers. The full area inventory is in
`COMPLETE_DATABASE_WRITE_INVENTORY.md`. No complete coverage percentage is claimed until a
function-level inventory maps every mutation to a fenced transaction and test.
