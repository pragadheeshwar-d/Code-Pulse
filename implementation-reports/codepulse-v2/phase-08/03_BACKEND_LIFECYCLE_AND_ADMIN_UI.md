# Phase 8 — Backend Lifecycle Endpoints & Super Admin Operations UI

## Backend Changes

1. **Readiness & Internal Lifecycle Endpoints** (`backend/src/app.ts`):
   - `/health/ready` returns `dbConnected`, `nodeId`, and `version` (returning `dbConnected: false` on `503`).
   - Added `POST /_internal/quiesce` and `POST /_internal/drain` authenticated by `OPS_AUTH_SECRET` / `GATEWAY_ORIGIN_SECRET`, invoking `setServerDraining` from `gatewayOrigin.middleware.js`.
   - `verifyGatewayOrigin` enforces `403` on unsigned direct origin requests when `GATEWAY_ORIGIN_SECRET` is configured.

2. **Super Admin Infrastructure Routes** (`backend/src/routes/phase7.routes.ts`):
   - `GET /admin/infrastructure/servers` queries live gateway `/_ops/status` and `/_ops/capabilities` when `GATEWAY_URL` + `OPS_AUTH_SECRET` are configured; otherwise honestly reports `gatewayConnected: false` and `codepulse1: UNKNOWN`.
   - Added `POST /admin/infrastructure/rotation/:action` (`rotate`, `pause`, `resume`) protected by `requireAuth`, `requireRole('super_admin')`, `requireRecentReauth`, and audit logging.

## Frontend Changes

1. **API Client & Operations Page** (`frontend/src/services/api.ts`, `frontend/src/pages/admin/AdminOperationsPage.tsx`):
   - Added `api.phase7.controlRotation`.
   - Updated `AdminOperationsPage` to display Gateway Coordinator status, epoch, `sharedDbDegraded`, `transitionHistory`, and gated `pause` / `resume` / `rotate` buttons (disabled in `LOCAL / MANUAL MODE`).

## Verification

- `backend`: `npm run build` (`tsc`) — **PASS** (`exit 0`).
- `frontend`: `npx tsc --noEmit` & `npm run build` — **PASS** (`exit 0`).
- Playwright E2E (`frontend/e2e/codepulse-v2.spec.ts` — `Phase 8: Super Admin Operations & Gateway Coordinator Status`): **PASS** (`4.9s`), verifying `Gateway Coordinator:`, `LOCAL / MANUAL MODE`, `Automation: manual`, `codepulse1`, and disabled `rotate` button.
