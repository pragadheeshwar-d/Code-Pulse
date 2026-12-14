# Authenticated Replication Transport

`backend/src/replication/transport.ts` adds an internal-only Express endpoint:

`POST /internal/replication/events`

The endpoint requires both `REPLICATION_PEER_SECRET` and
`REPLICATION_PEER_NODE_ID`. Requests must include an HMAC of the JSON body in
`X-CodePulse-Replication-Auth`; the receiver separately validates the event
signature, source identity, checksum, sequence, duplicate state, and handler.

The route is not a public application API and returns 503 when unconfigured.
It is currently mounted with an empty handler registry, so unknown application
events are rejected rather than silently applied. Peer TLS/reverse-proxy
configuration and complete event handlers remain deployment blockers.
