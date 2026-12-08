# CodePulse Failover Proxy (Cloudflare Worker)

Canonical reverse proxy and 8-state health monitor for CodePulse (`PRIMARY_ACTIVE`, `PRIMARY_SLEEPING`, `PRIMARY_UNAVAILABLE`, `BACKUP_CHECKING`, `BACKUP_ACTIVE`, `PRIMARY_RECOVERING`, `FAILBACK_PENDING`, `BOTH_UNAVAILABLE`).

## Setup

1. Create a Cloudflare KV namespace and bind it as `FAILOVER_KV` in `wrangler.jsonc`.
2. Configure secrets via `wrangler secret put`:
   - `PRIMARY_URL` (e.g. `https://5000-<primary-machine-id>.instabox.tech`)
   - `BACKUP_URL` (e.g. `https://5000-<backup-machine-id>.instabox.tech` or independent host)
   - `FAILOVER_ADMIN_TOKEN` (random 32+ char token for `/_failover/*`)
   - Optional: `EXPECTED_VERSION` (must match `/health` `version` on both nodes)
   - Optional: `INSTABOX_API_KEY_PRIMARY`, `INSTABOX_MACHINE_ID_PRIMARY` (distinguishes platform cooldowns from app errors)
3. Deploy:
   ```bash
   npx wrangler deploy
   ```
4. Point Vercel's `VITE_API_BASE_URL` and both backends' `BETTER_AUTH_URL` / `BACKEND_URL` (plus Google OAuth redirect URI) to the proxy's canonical URL.
