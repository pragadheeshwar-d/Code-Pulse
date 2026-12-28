# 16 — API Architecture

## 1. Consolidated & Hardened API Contracts
- **Error Handling (`F-007`)**: All route catch blocks delegate to centralized `errorHandler` (`next(err)`), returning sanitized `{ success: false, error, request_id }` in production without raw SQL/internal `err.message`.
- **Idempotency**: Preserve `idempotencyMiddleware` (`X-Idempotency-Key` + `request_idempotency` table) for safe retries of `POST`/`PATCH`/`DELETE` across server failover.
- **New / Consolidated Endpoints Planned**:
  - `GET /api/dashboard/summary` (consolidated L2-cached student summary)
  - `GET/POST/PATCH /api/professor/departments*`
  - `GET/POST/PATCH /api/professor/courses*`, `/api/courses*`
  - `GET/POST /api/professor/announcements*`
  - `GET/POST /api/admin/users*`, `/api/admin/sync-jobs*`, `/api/admin/servers*`
