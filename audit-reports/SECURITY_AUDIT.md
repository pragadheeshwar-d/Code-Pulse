# Security Audit — CodePulse

| ID | Severity | Area | Finding | Remediation |
|---|---|---|---|---|
| **SEC-01** | **P1** | Auth / Secret | `backend/src/auth/auth.ts:32-33` falls back to a hardcoded dev secret if `BETTER_AUTH_SECRET` is unset in non-production. | Acceptable in dev; ensure `NODE_ENV=production` and `BETTER_AUTH_SECRET` (>=32 chars) in all deployed environments. |
| **SEC-02** | **P1** | Rate Limiting | `backend/src/app.ts:78-117` uses in-memory `express-rate-limit` store; not shared across Server A and Server B. | Move rate-limit store to PostgreSQL or Redis if running dual nodes. |
| **SEC-03** | **P2** | Routing / CORS | `backend/src/app.ts:65` allows any origin when `NODE_ENV !== 'production'`. | Enforce `NODE_ENV=production` and explicit `FRONTEND_URL` / `CORS_ORIGIN`. |
| **SEC-04** | **P2** | Fencing | `withPostgresFencedTransaction` is not enforced on all mutation routes; relies on `writeAdmissionMiddleware`. | Wrap all state-changing DB writes in `withPostgresFencedTransaction`. |
| **SEC-05** | **P3** | Token Storage | `frontend/src/services/api.ts:40` stores bearer token in `sessionStorage` alongside `httpOnly` cookies. | Prefer `httpOnly` cookies only where possible. |
