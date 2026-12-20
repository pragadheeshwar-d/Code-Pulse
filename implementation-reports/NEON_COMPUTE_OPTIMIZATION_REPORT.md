# Neon Compute Optimization Report — CodePulse

- **Finding**: `startOwnershipRenewalWorker` (`backend/src/server.ts`) renews `ownership_state` every `OWNERSHIP_RENEWAL_INTERVAL_MS` (default `20_000` ms) with `OWNERSHIP_LEASE_TTL_MS` (default `60_000` ms).
- **Impact**: A 20-second heartbeat keeps Neon compute active 24/7 (~720 compute hours/month), **exceeding Neon's 191.9 compute hours/month free-tier limit**.
- **Trade-off**: Continuous 24/7 active-passive failover with short lease TTLs is incompatible with Neon free-tier auto-suspend. Either upgrade to Neon Launch (~$19/mo) for 24/7 production, or accept cold-start/manual ownership re-acquisition on wake-up.
