# SQLite vs PostgreSQL Decision

| Criterion | SQLite | PostgreSQL |
|---|---|---|
| Existing application compatibility | Strong | Requires adapter/migration |
| Current repository support | Implemented | Not implemented |
| Single-node transactions | Strong | Strong |
| Two-node replication | Custom outbox/snapshot | Native options, still needs fencing |
| Operational dependency | Low | Higher |
| Safe promotion with two nodes | Not automatic | Not automatic |

Decision: retain SQLite for the local InstaBox implementation because it is the
existing runtime and can be tested directly. PostgreSQL may be preferable only
after InstaBox persistent service, networking, storage, and fencing capabilities
are independently verified. It does not automatically solve split-brain.
