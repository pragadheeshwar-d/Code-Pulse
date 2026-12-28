# 03 — Cross-Server Cache Security and Consistency

- **PostgreSQL `cache_versions` (Migration `015`)**: Versioned deterministic keys (`v2:{scope}:{scopeId}:{resource}:v{version}`) bumped transactionally via `layeredCache.bumpScopeVersion(scopeKey, client)` on mutations (sync, goals, profile).
- **Authoritative Authz Before Serve**: `requireAuth`, `requireRole`, and `resolveAuthorizedInstitution()` ALWAYS execute against authoritative DB state before returning any cached response body.
- **Cloudflare / CDN Safety**: `backend/src/app.ts` sets `Cache-Control: private, no-store` on all non-GET or authenticated `/api` responses (`Authorization` or `Cookie`).
- **Verified**: `tests/phase3_caching_and_optimization.test.ts` confirmed that revoking a professor's membership immediately returns `403` on both Server A and Server B even when cached.
