# Split-Brain and Fencing Analysis

SQLite `BEGIN IMMEDIATE` serializes transactions within one database file. It
cannot serialize transactions on two independent InstaBox disks. A heartbeat,
health probe, or lease copied between machines cannot prevent the old primary
from committing locally after a network partition.

Safe automatic promotion therefore requires either:

1. one shared authoritative database transaction boundary; or
2. an independent authority with enforceable fencing of the old writer.

The current two-node setup proves neither. Automatic failover must remain
disabled.
