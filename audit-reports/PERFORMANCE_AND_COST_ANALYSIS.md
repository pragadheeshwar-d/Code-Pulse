# Performance & Cost Analysis — CodePulse

## 1. Concurrency & Connection Pool Estimates
- **Pool Config**: `PG_POOL_MAX = 10` per backend instance (`postgres.adapter.ts:16`).
- **10–100 Concurrent Users**: Easily handled by 1 active backend (`max: 10` connections) + Neon `-pooler` endpoint.
- **300–1,000 Concurrent Users**: Requires Neon pooled connection string (PgBouncer) and increasing `PG_POOL_MAX` or horizontal read scaling; external platform syncs (LeetCode/Codeforces/GFG) are rate-limited by upstream APIs, not Neon.

## 2. Free-Tier Compatibility (Neon + Vercel + InstaBox)
- **Neon Free Tier**: 0.5 GB storage, 191.9 compute hours/month, auto-suspend after 5 min inactivity.
  - **Impact**: `startOwnershipRenewalWorker` (`server.ts:44-52`) queries Neon every **20 seconds**, which **prevents Neon auto-suspend** while Server A is running! On a 24/7 single active primary, that consumes ~720 compute hours/month, **exceeding Neon's 191.9h/month free-tier compute limit**.
- **Recommendation**: Either upgrade Neon to Launch/Scale plan (~$19/mo) or increase renewal/heartbeat intervals if using free tier for dev only.
