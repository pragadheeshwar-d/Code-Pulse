# CodePulse InstaBox Failover Controller

This package contains the local, platform-neutral safety core for CodePulse active/standby failover.

It deliberately does not call InstaBox lifecycle APIs. Production integration must provide two separately scoped account credentials and an authorized lifecycle adapter. The safety core requires:

- monotonically increasing ownership epochs;
- expiring leases and fencing tokens;
- checksum-verified, ordered, idempotent replication;
- promotion only after the target ledger is fully synchronized.

The current simulator is not evidence of production failover. It is used to test state-machine and replication invariants without starting or stopping InstaBox machines.
