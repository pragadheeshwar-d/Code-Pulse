# 12 — API Routing Options Evaluation

> **Pending User Approval**: No routing provider is approved yet. Existing `gateway-worker/` is preserved for evaluation.

| Criterion | Option A: Reuse & Harden `gateway-worker/` (Cloudflare Worker + Durable Object) | Option B: Vercel Functions Proxy / Edge Middleware | Option C: External Health-Aware Reverse Proxy / DNS Failover |
|---|---|---|---|
| **Current Repo Readiness** | **High** (`gateway-worker/` + `RoutingCoordinatorDO` + `wrangler.toml` + `gatewayOrigin.middleware.ts` already built) | **Low** (must be written from scratch) | **Low** (requires external infra/VPS) |
| **Cost / Free Tier** | Free tier: 100k req/day (Workers), Durable Objects have free tier limits (paid $5/mo plan recommended for DO) | Vercel Hobby: 10s–60s function timeout, serverless execution limits, bandwidth caps | Varies (DNS TTL propagation 30s–300s causes stale routing) |
| **State & Alternation** | **Strong** — `RoutingCoordinatorDO` provides strongly consistent single-coordinator state, cron triggers (`*/15 * * * *`), `/_ops/*` | **Weak** — Serverless functions are stateless; requires external state store (e.g., Upstash/Neon, waking Neon) | **Weak** — No atomic drain/alternation state machine |
| **Auth, Cookies, OAuth** | Full `Set-Cookie`, `Authorization`, and `/api/auth/callback/google` forwarding already implemented in `request-proxy.ts` | Supported, but Vercel Edge/Function body size limits (4.5 MB) & timeout constraints apply | DNS-level doesn't inspect HTTP `/health/ready` atomically |
| **Latency & Security** | Edge-global (<20ms overhead), HMAC `verifyGatewayOrigin` prevents bypassing router | Adds serverless cold-start latency | Low latency, but no origin HMAC signing |
| **Server Wake-Up** | Can trigger InstaBox wake-up/webhook if InstaBox supports an API | Can trigger webhook, subject to function timeout | External cron required |

## Recommendation
**Recommend Option A (Reuse & Harden `gateway-worker/`)**, provided the user approves Cloudflare Workers + Durable Objects, because it already implements `RoutingCoordinatorDO`, strict CORS, cookie/OAuth forwarding, idempotent-only failover retries, and HMAC origin verification (`gatewayOrigin.middleware.ts`). **Awaiting explicit user approval.**
