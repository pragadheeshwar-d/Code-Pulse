# Final Deployment Preflight

**Decision: NOT READY — TECHNICAL BLOCKERS REMAIN.**

| Check | Result |
|---|---|
| Frontend production build | PASS |
| Backend production build | PASS |
| Worker typecheck | PASS |
| Backend tests | PASS: 15 files, 107 tests |
| Local D1 smoke | PASS |
| Worker integration harness | NOT AVAILABLE |
| Worker/D1 complete outbox migration | INCOMPLETE |
| D1 commit-boundary fencing | NOT VERIFIED |
| Receiver/replay | NOT STARTED |
| Snapshots/recovery | NOT STARTED |
| Bidirectional replication | NOT STARTED |
| Full failover simulation | NOT STARTED |
| InstaBox SQLite adapter/role guard | PASS locally |
| Standby write rejection test | PASS locally |
| InstaBox read-only inspection | BLOCKED by active-shell authentication |
| Deployment | NOT EXECUTED |

The frontend build emitted a non-fatal dynamic/static import chunking warning.
Wrangler local tests emitted an EPERM log-file warning but completed the local
D1 commands successfully.
