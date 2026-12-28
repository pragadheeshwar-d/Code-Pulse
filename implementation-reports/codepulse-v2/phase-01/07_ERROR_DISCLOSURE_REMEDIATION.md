# 07 — Error Disclosure Remediation (`F-007`)

- **Root Cause**: 90+ `res.status(500).json({ success: false, error: err.message })` blocks in `portal.routes.ts`, `leaderboard.routes.ts`, `api.routes.ts`, `domain.routes.ts`, and `settings.routes.ts` leaked raw internal `err.message` strings.
- **Implemented Remediation**:
  - Added `sendSanitizedError(res, req, err, statusCode)` in `backend/src/middleware/error.middleware.ts`, logging full details server-side with `request_id` and returning `'An unexpected error occurred. Please try again later.'` when `NODE_ENV === 'production'` and `statusCode >= 500`.
  - Replaced raw `res.status(500).json(...)` calls across `portal.routes.ts`, `leaderboard.routes.ts`, `api.routes.ts`, `domain.routes.ts`, and `settings.routes.ts`.
