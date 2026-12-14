# Replication Security

The local transport requires a peer HMAC secret and expected peer node ID. The
event receiver additionally validates event signatures, source identity,
checksums, payload size, sequence, duplicates, and registered handlers.

TLS must be terminated by a verified private reverse proxy or Node HTTPS server
with test certificates in local integration. No production certificates or
secrets are present in the repository. The transport is intentionally mounted
with an empty handler registry until event completeness is proven.
