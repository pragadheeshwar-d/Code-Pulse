# Server B Standby Architecture

Server B runs the same Node.js artifact with `NODE_ROLE=standby` and
`ENABLE_AUTO_SYNC=false`. The new write-admission middleware returns
`STANDBY_READ_ONLY` for application mutations. Readiness endpoints expose the
role and database health.

The standby must receive only authenticated, ordered, checksum-verified outbox
replay and must not receive application writes. The receiver is not yet
implemented, so Server B is not ready for production standby promotion.
