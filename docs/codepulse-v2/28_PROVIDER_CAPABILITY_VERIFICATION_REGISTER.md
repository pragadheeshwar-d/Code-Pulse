# 28 — Provider Capability Verification Register

> **Rule**: Architecture approval (`D-01`–`D-07`) does NOT equal verified provider runtime capability. All items below are **UNVERIFIED — MANDATORY GATE BEFORE PHASE 8 DEPLOYMENT**.

| Provider | Capability to Verify | Current Status | Blocking Impact |
|---|---|---|---|
| **InstaBox** (`codepulse`, `codepulse1`) | Daily/monthly runtime quotas, idle sleep/cooldown rules, programmatic wake-up/start APIs, terms for alternating servers, actual 7h (`25200s`) sustainability | **UNVERIFIED** | Determines whether conditional 7h rotation (`D-02`) and 24h availability are feasible |
| **Cloudflare Workers + DO** | Free/paid tier request limits, Durable Object storage/invocation quotas, Cron trigger reliability (`*/15 * * * *`), `wrangler` deployment permissions | **UNVERIFIED** | Determines `gateway-worker/` operational bounds (`D-01`) |
| **Neon PostgreSQL** | Free/current tier compute-hour quota, auto-suspend cold-start latency, max concurrent connections across 2 servers (`PG_POOL_MAX=5` each), PITR availability | **UNVERIFIED** | Determines pool sizing & backup/recovery SLA |
| **Vercel** | Hobby/Pro build & bandwidth limits, `VITE_API_BASE_URL` pointing to Cloudflare Worker origin | **UNVERIFIED** | Frontend hosting limits |
