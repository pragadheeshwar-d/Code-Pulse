# Phase 7 — Remaining Findings & Pending External/Browser Checks

## 1. Unexecuted Local Browser E2E

- **Playwright Browser Verification**: Not executed locally because `playwright` is not installed in the workspace (`npx --no-install playwright --version` failed with missing `playwright@1.66.1`). End-to-end browser journeys for Student, Professor, and Super Admin portals remain pending until Playwright is installed or run in an environment with browser binaries.

## 2. External & Phase 8 Items (Out of Scope / Unauthorized in Phase 7)

- **Live Google OAuth & Live Coding Platform Sync**: Pending real external credentials/accounts; local verification uses controlled test boundaries.
- **Two-Server Alternation & Provider Capability Verification**: `GET /api/admin/infrastructure/servers` reports the local `codepulse` process and marks `codepulse1` as `UNKNOWN` until Phase 8 alternation/control-plane verification is authorized and executed.
- **Production Deployment**: No changes were deployed to Vercel, InstaBox, Cloudflare Workers, or production Neon PostgreSQL.
