# 04 — Frontend Audit

## 1. Build, TypeScript & Bundle Verification

- **TypeScript (`npx tsc --noEmit`)**: **PASSED** (`exit 0`).
- **Vite Production Build (`npm run build`)**: **PASSED** (`exit 0`, `2322` modules transformed in `40.14s`).
- **Bundle Warnings & Sizes**:
  - `dist/assets/charts-vendor-FOd95d6E.js`: **`569.04 kB` (`159.58 kB` gzip)** — exceeds Vite's 500 kB chunk warning threshold (Recharts bundle).
  - `dist/assets/index-SKcyiapl.js`: `268.79 kB` (`70.71 kB` gzip).
  - `ProfilePage.tsx`: Vite warns that `ProfilePage.tsx` is both dynamically imported (`lazy(() => import('./pages/ProfilePage'))` in `App.tsx`) and statically imported (`deriveUsernameHandle` in `App.tsx:16` and `CodePulseCardPage.tsx`), preventing code-splitting.

## 2. Architecture, Routing & State Management

- **Routing**: Custom client-side path/history routing in `frontend/src/App.tsx` (`VALID_NAV_ITEMS`, `NAV_TO_PATH`, `parsePublicProfileRoute`) rather than `react-router-dom`. Supports 25 internal nav views + `/@handle` and `/@handle/card` public routes + `/verify-email` and `/reset-password`.
- **API Client (`frontend/src/services/api.ts`)**:
  - Uses `VITE_API_BASE_URL` (fallback `VITE_API_URL`, dev fallback `/api`).
  - Includes `AbortController` timeout (`25000ms`), single retry with jitter on `502/503/504` for safe `GET/HEAD`, in-flight request deduplication (`inflightGets`), and 4s `shortGetCache`.
  - Stores Bearer fallback token in `sessionStorage` (`codepulse_session_token`) alongside `credentials: 'include'` for Better Auth cookies.
- **Auth Client (`frontend/src/lib/auth-client.ts`)**: Uses `better-auth/react` `createAuthClient` with `credentials: 'include'`.
- **Environment Exposure**: Only `VITE_API_BASE_URL` and `VITE_API_URL` referenced via `import.meta.env`. No secrets or hardcoded `instabox`/`workers.dev` URLs found in `frontend/src/`.

## 3. Identified Frontend Defects

1. **P1 — Zero React Error Boundaries**: Scanning all 79 `.ts`/`.tsx` files in `frontend/src/` confirms **0 `ErrorBoundary` / `componentDidCatch` / `getDerivedStateFromError` implementations**. Any uncaught render error in a chart or lazy page crashes the entire application to a blank screen.
2. **P2 — Static + Dynamic Import Conflict on `ProfilePage.tsx`**: `App.tsx:16` imports `deriveUsernameHandle` statically from `./pages/ProfilePage`, negating `lazy()` splitting.
3. **P2 — Oversized `charts-vendor` Chunk (`569 kB`)**: Recharts is bundled into a single large chunk.
4. **P3 — Unused Legacy File `frontend/src/services/primaryDiscovery.ts`**: Still present in `frontend/src/services/` despite retirement of multi-origin discovery.
5. **Runtime Browser Verification Note**: Live interactive browser E2E against a running production/staging backend was not executed in this read-only audit; UI rendering and flows are assessed via static inspection and `tsc`/`vite build` verification.
