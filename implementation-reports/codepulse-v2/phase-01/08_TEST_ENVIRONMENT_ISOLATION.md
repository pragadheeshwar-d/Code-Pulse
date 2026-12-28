# 08 — Test Environment Isolation (`F-017`)

- **Implemented Remediation**:
  - `backend/src/auth/auth.ts`: Skips `dotenv.config()` when `VITEST === 'true' || NODE_ENV === 'test'` so production `.env` secrets are never loaded during tests.
  - `backend/src/email/brevo.ts`: Forces mock email mode in test environments unless `ALLOW_LIVE_EMAIL_IN_TESTS === 'true'`, preventing unintended outbound HTTP calls to `api.brevo.com`.
  - `backend/tests/setup.ts` (registered in `backend/vitest.config.ts`): Enforces `NODE_ENV='test'`, `ENABLE_AUTO_SYNC='false'`, clears `BREVO_API_KEY` / `GOOGLE_CLIENT_*`, and throws immediately if `DATABASE_URL` points to `.neon.tech`.
