# CodePulse — GitHub API Error Handling & Test Reliability Fix Report

**Date:** 2026-12-07  
**Verdict:** **FIX VERIFIED LOCALLY**

---

## 1. Executive Summary
- Fixed inaccurate GitHub API error mapping in both the Express backend (`backend/src/routes/domain.routes.ts`) and Cloudflare Worker (`worker/routes/domain.ts`), where any non-2xx upstream response from `https://api.github.com/users/:username` was unconditionally converted into HTTP `404` (`GitHub user not found`).
- Added an 8-second `AbortController` timeout, safe JSON/shape validation, and header/body inspection for rate limiting (`429` / `403` with `X-RateLimit-Remaining: 0`, `Retry-After`, or rate-limit message) vs non-rate-limit `403` vs `5xx`/network/timeout failures.
- Eliminated live `api.github.com` dependencies in `backend/tests/github.multiuser.test.ts` and `backend/tests/integration.test.ts` using scoped `vi.spyOn(globalThis, 'fetch')` mocks that pass through all local HTTP requests to the real Express app, middleware, and SQLite database.
- The complete backend test suite now passes **12/12 test files (101/101 tests)**.

---

## 2. Root Cause
- Both `POST /api/github/connect` and `GET /api/github` were properly mounted under `/api` in `backend/src/routes/domain.routes.ts` and `worker/routes/domain.ts`.
- The `404` failures in `github.multiuser.test.ts` and `integration.test.ts` occurred because:
  1. Both tests made live unauthenticated requests to `https://api.github.com/users/torvalds`, which returned **`HTTP 403`** (`API rate limit exceeded`).
  2. `if (!ghRes.ok)` in `domain.routes.ts` (and `worker/routes/domain.ts`) returned `404` (`GitHub user "${cleanUsername}" not found`) for every non-OK response, masking upstream `403` rate limits and `5xx` errors as missing users.

---

## 3. Files Inspected
- `backend/src/routes/domain.routes.ts`
- `worker/routes/domain.ts`
- `backend/tests/github.multiuser.test.ts`
- `backend/tests/integration.test.ts`
- `backend/src/middleware/auth.middleware.ts`
- `backend/src/db/schema.ts`

---

## 4. Files Modified
- **Created `backend/src/utils/github.ts`**: Added `fetchGitHubUserProfile` with 8s timeout, safe JSON/shape validation, and accurate HTTP status/error mapping.
- **Modified `backend/src/routes/domain.routes.ts`**: Updated `GET /api/github` and `POST /api/github/connect` to use `fetchGitHubUserProfile` and forward `Retry-After` on `429`.
- **Created `worker/services/github.ts`**: Added `fetchWorkerGitHubUserProfile` with matching timeout, validation, and error mapping for Cloudflare Workers.
- **Modified `worker/routes/domain.ts`**: Updated `GET /api/github` and `POST /api/github/connect` to use `fetchWorkerGitHubUserProfile`.
- **Modified `backend/tests/github.multiuser.test.ts`**: Scoped `fetch` mock for `https://api.github.com/users/*` with `afterEach` cleanup; added multi-user auth/ownership/duplicate-update tests and error-mapping tests (`404`, `429`, `403` forbidden, `500`, network failure, `504` timeout, invalid JSON, invalid shape).
- **Modified `backend/tests/integration.test.ts`**: Scoped `fetch` mock for `https://api.github.com/users/*` with `afterEach` cleanup in the GitHub persistence test.

---

## 5. GitHub API Error Handling
| Upstream Condition | Application Response (`POST /api/github/connect`) | Code |
|---|---|---|
| `200 OK` with valid `login` | `200 OK` (stores/updates connection) | — |
| Invalid/blank `username` | `400 Bad Request` | — |
| Missing/invalid auth | `401 Unauthorized` | — |
| `404 Not Found` | `404 Not Found` | `GITHUB_USER_NOT_FOUND` |
| `429` or `403` with `X-RateLimit-Remaining: 0`, `Retry-After`, or rate-limit message | `429 Too Many Requests` (+ `Retry-After` header) | `GITHUB_RATE_LIMIT` |
| `403` without rate-limit indicators | `502 Bad Gateway` | `GITHUB_UPSTREAM_FORBIDDEN` |
| `5xx` or other `!ok` status | `502 Bad Gateway` | `GITHUB_UPSTREAM_ERROR` |
| Network failure (`fetch` rejection) | `502 Bad Gateway` | `GITHUB_NETWORK_ERROR` |
| Invalid JSON / missing `login` | `502 Bad Gateway` | `GITHUB_INVALID_JSON` / `GITHUB_INVALID_RESPONSE` |
| Request timeout (`AbortError`, 8s) | `504 Gateway Timeout` | `GITHUB_TIMEOUT` |

---

## 6. Test Isolation
- Both `github.multiuser.test.ts` and `integration.test.ts` spy on `globalThis.fetch` and intercept **only** URLs starting with `https://api.github.com/users/`.
- Local HTTP requests (`http://localhost:...`) pass through to `realFetch`, exercising the real Express router, `requireAuth`, `resolveAuth`, request validation, and SQLite persistence.
- `afterEach(() => vi.restoreAllMocks())` ensures mocks never leak across tests.

---

## 7. Multi-User Security
- Verified in `github.multiuser.test.ts` (3/3 passed):
  - Unauthenticated `POST /api/github/connect` returns `401`.
  - User A (`torvalds`) and User B (`octocat`) remain isolated; User C sees `connected: false`.
  - User B calling `DELETE /api/github` does not affect User A's connection.
  - Reconnecting for the same user updates the single `(user_id, platform)` row via `ON CONFLICT(user_id, platform) DO UPDATE`.
- `verification.ownership.test.ts` (24/24) and `security.penetration.test.ts` (13/13) all passed.

---

## 8. Test Results
- **Individual GitHub Multi-User (`cd backend && npx vitest run tests/github.multiuser.test.ts --fileParallelism=false`)**: **3 passed, 0 failed**
- **Individual Integration (`cd backend && npx vitest run tests/integration.test.ts --fileParallelism=false`)**: **7 passed, 0 failed**
- **Complete Backend Suite (`npm test` -> `vitest run --fileParallelism=false`)**: **12/12 files passed, 101/101 tests passed, 0 failed, 0 skipped**:
  - `verification.ownership.test.ts`: 24/24 PASS
  - `atcoder.codeforces.test.ts`: 18/18 PASS
  - `security.penetration.test.ts`: 13/13 PASS
  - `practice.hub.test.ts`: 10/10 PASS
  - `auth.system.test.ts`: 7/7 PASS
  - `integration.test.ts`: 7/7 PASS
  - `unit.test.ts`: 7/7 PASS
  - `motivation.test.ts`: 5/5 PASS
  - `gfg.verification.test.ts`: 4/4 PASS
  - `github.multiuser.test.ts`: 3/3 PASS
  - `database.concurrency.test.ts`: 2/2 PASS
  - `maintenance.execution.test.ts`: 1/1 PASS
- **Worker Bundle (`npx wrangler deploy --dry-run`)**: **PASS** (`1373.36 KiB` / gzip `238.66 KiB`)
- **Diff Hygiene (`git diff --check`)**: **PASS** (0 errors)

---

## 9. Remaining Issues
- None in the local backend test suite or GitHub error handling.
- Note: Running `vitest` from the repo root with `--prefix backend` instead of `cd backend` can cause `integration.test.ts` (which does not call `closeDb()` in `beforeEach`) to reuse a root-relative DB handle; `npm test` (`cd backend && npm test`) runs cleanly.
- Remote Cloudflare D1 verification remains pending until quota reset / approval.

---

## 10. Final Verdict
**FIX VERIFIED LOCALLY**

- **Git commit:** NOT PERFORMED  
- **GitHub push:** NOT PERFORMED  
- **Cloudflare deployment:** NOT PERFORMED  
- **Production D1 writes:** NOT PERFORMED  
