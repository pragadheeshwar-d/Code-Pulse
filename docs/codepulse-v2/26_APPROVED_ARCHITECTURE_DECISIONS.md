# 26 — Approved Architecture Decisions (D-01 through D-07)

All seven architecture and policy decisions were **explicitly approved** by the project owner on 2026-12-26.

| ID | Decision | Approved Configuration | Target Phase | Dependencies & Verification Gate |
|---|---|---|---|---|
| **D-01** | **Routing Provider** | **Cloudflare Worker + Durable Object** (`gateway-worker/` & `RoutingCoordinatorDO`). Routing & coordination only; Neon PG remains authoritative; both InstaBox servers retain equivalent R/W permissions. | Phase 8 | Cloudflare Workers/DO limits & InstaBox compatibility verified before Phase 8 deploy. |
| **D-02** | **Server Rotation Policy** | **Conditional 7-hour rotation** (`SERVER_ROTATION_INTERVAL_SECONDS=25200`). | Phase 8 | **Mandatory Gate**: Must verify InstaBox quotas, cooldowns, wake-up APIs, and terms. Do NOT assume 24/7 availability without proof. |
| **D-03** | **Synchronization Policy** | `ENABLE_AUTO_SYNC=false`, `SYNC_COOLDOWN_HOURS=6`, `MAX_USER_SYNCS_PER_DAY=4`. Persistent server-side cooldown/quota across all 6 connected platforms. | Phase 4 | Cooldown & quota persistence in Neon PG; no page-load syncs. |
| **D-04** | **Institution Enrollment** | **Direct enrollment with eligibility validation** (Profile -> Institution -> code + academic info -> active membership). Approval & invite modes remain configurable. | Phase 5–6 | Rate limiting, code expiration/revocation, zero privilege escalation. |
| **D-05** | **Professor Permission Model** | **Three primary portals only**: Student/Public, Professor (with **Institution Admin** permission tier), Super Admin. | Phase 6–7 | Strict `institution_id` isolation & server-side RBAC. |
| **D-06** | **Balanced Cache & Retention** | Latest stats: account lifetime; Daily snapshots: 90d; Weekly history: long-term; Sync logs: 30d success / 90d failed; Audit logs: 180d; Caches: 5m browser, 15m backend stats, 10–15m leaderboard, 24h metadata. | Phase 3 | Aggregate before pruning; never destroy assignment evidence; no destructive cleanup in Phase 1; cross-server authz correctness. |
| **D-07** | **Assignment Evaluation** | **Evidence-based automatic evaluation with manual review fallback** (verified account + canonical problem ID + accepted status + timestamp). | Phase 6 | Unverified/manual auditable review where submission evidence is unavailable. |
