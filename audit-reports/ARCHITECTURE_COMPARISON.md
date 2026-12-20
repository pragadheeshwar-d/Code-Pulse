# Architecture Comparison — CodePulse

| Criterion | Option A: Single Backend + Shared Neon | Option B: Dual Backend Active-Passive + Shared Neon | Option C: Dual Backend Active-Active + Shared Neon | Option D: On-Demand Standby + Shared Neon | Option E: Hybrid Worker + Shared Neon |
|---|---|---|---|---|---|
| **Data Consistency** | High (single writer) | High (with `FOR UPDATE` fencing) | **Low** (unsafe: in-memory rate limits, `node-cron` duplicates) | High (with fencing) | Low (D1/Worker deleted) |
| **Failover / Availability** | Downtime during 8h InstaBox cooldown | **Zero/Low downtime** (A -> B rotation) | High if stateless (not current app) | Medium (wake-up latency) | N/A |
| **Code Changes Needed** | Minimal | Medium (wire `AlternationController` + InstaBox API) | Major (distributed locks, Redis rate-limit) | Medium-High (wake-up + health) | Major (reintroduce Worker) |
| **Free-Tier Compatible** | Yes | **Yes** | Yes | Yes | Yes |
| **Production Suitability** | Good for dev/single-node | **Recommended** | **Not Safe** | Viable variant of Option B | Not Recommended |

## Recommendation
**Option B (Dual Backend Active-Passive + Shared Neon)** — with Server A (`codepulse`) as active primary and Server B (`codepulse1`) as standby (or on-demand standby per Option D). It directly solves InstaBox's ~8-hour runtime/cooldown limit while avoiding active-active race conditions.
