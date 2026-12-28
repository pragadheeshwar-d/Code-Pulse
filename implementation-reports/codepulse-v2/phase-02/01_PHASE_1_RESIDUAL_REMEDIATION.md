# 01 — Phase 1 Residual Remediation

1. **Vitest & Tinypool Vulnerabilities (`backend`, `services/atcoder-verifier`, `gateway-worker`)**: Upgraded `vitest` from `3.2.x` to `^5.1.2`.
2. **Node-Cron / `uuid` Moderate Vulnerability (`backend`)**: Upgraded `node-cron` from `^3.0.3` to `^4.6.2` and updated `backend/src/jobs/sync.job.ts` `ScheduledTask` import.
3. **Gateway Worker Tests Restored**: Installed `vitest@^5.1.2` in `gateway-worker/`; `npm run typecheck` (`exit 0`), `npm test` (**7 files / 13 tests passed, `exit 0`**), `npm audit` (**0 vulnerabilities, `exit 0`**).
4. **Password Policy Hardening (`settings.routes.ts` & `auth.routes.ts`)**: Enforced 15–64 char length and `Buffer.byteLength(val, 'utf8') <= 72` (preventing silent bcrypt truncation on Unicode) on `POST /api/auth/register` and `POST /api/settings/security/change-password`.
5. **Zero Vulnerabilities**: `npm audit` (both full and `--omit=dev --audit-level=high`) now returns **`0 vulnerabilities` (`exit 0`)** across `backend`, `frontend`, `gateway-worker`, and `services/atcoder-verifier`.
