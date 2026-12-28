# Phase 8 — Stage 8.1 Provider Capability Classification

## Classification Summary

| Capability | Classification | Notes |
|---|---|---|
| Cloudflare Worker request proxying & HMAC origin signing | **Verified in isolated environment** | Verified in `gateway-worker/tests/*.test.ts` (`8` files, `16` tests passing). |
| Cloudflare Durable Object (`RoutingCoordinatorDO`) persistent state, epoch fencing, crash recovery | **Verified in isolated environment** | Verified via `phase8_lifecycle_and_recovery.test.ts` (`3/3` tests passing). |
| Two independent backend OS processes sharing PostgreSQL | **Verified in isolated environment** | Verified via `backend/tests/phase8_two_server_alternation.test.ts` (`3/3` tests passing, PIDs `10728` & `20112`). |
| InstaBox programmatic server start/stop/wake/sleep API | **Unsupported / Unknown locally** | No verified programmatic InstaBox lifecycle API endpoint is available locally; `SERVER_LIFECYCLE_MODE` defaults to `manual`, `ROTATION_ENABLED="false"`, `FAILOVER_ENABLED="false"`. |
| Conditional 7-hour rotation (`ROTATION_INTERVAL_SECONDS=25200`) | **Requires authorized live verification** | Configured as `25200` in `gateway-worker/wrangler.toml`, but automation is disabled by default (`ROTATION_ENABLED="false"`) pending live InstaBox quota/cooldown verification. |
| Live Neon PostgreSQL & Cloudflare Workers deployment | **Requires authorized live verification** | Not executed; production deployment and production DB access are unauthorized. |

## Safety Posture

- `ROTATION_ENABLED="false"`
- `FAILOVER_ENABLED="false"`
- `SERVER_LIFECYCLE_MODE="manual"`
- `ROTATION_INTERVAL_SECONDS="25200"`
- No artificial keepalive requests or provider restriction workarounds are implemented.
