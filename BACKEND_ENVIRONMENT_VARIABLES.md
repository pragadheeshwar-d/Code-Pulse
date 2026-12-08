# CodePulse — Backend Environment Variables Reference

Never commit `.env` or `.dev.vars` to Git. Store production secrets only in `/data/codepulse/.env` on Instabox.sh.

| Variable | Required | Example / Format | Purpose |
|---|---|---|---|
| `NODE_ENV` | Yes | `production` | Enables production cookie security, CORS strictness, and error sanitization |
| `PORT` | Yes | `5000` | Port supplied by Instabox.sh / process manager (binds `0.0.0.0`) |
| `HOST` | No | `0.0.0.0` | Listen host (defaults to `0.0.0.0`) |
| `DATABASE_PATH` | Yes | `/data/codepulse/codetrack.sqlite` | Persistent SQLite WAL database path on `/data` |
| `BETTER_AUTH_SECRET` | Yes | `<32+ char random secret>` | Better Auth session & token signing secret |
| `JWT_SECRET` | Yes | `<32+ char random secret>` | JWT signing/verification secret |
| `VERIFICATION_HMAC_SECRET` | Recommended | `<32+ char random secret>` | HMAC-SHA256 secret for `CP-...` profile ownership challenge tokens |
| `BETTER_AUTH_URL` | Yes | `https://<instabox-https-host>` | Public HTTPS base URL of the backend |
| `BACKEND_URL` | Yes | `https://<instabox-https-host>` | Public HTTPS base URL of the backend |
| `FRONTEND_URL` | Yes | `https://codepulse.vercel.app` | Primary Vercel frontend origin for CORS, Better Auth, and email redirects |
| `CORS_ORIGIN` | Optional | `https://codepulse.vercel.app` | Comma-separated additional allowed origins |
| `GOOGLE_CLIENT_ID` | Optional | `<google-oauth-client-id>` | Google OAuth sign-in |
| `GOOGLE_CLIENT_SECRET` | Optional | `<google-oauth-client-secret>` | Google OAuth sign-in |
| `BREVO_API_KEY` | Optional | `<brevo-api-key>` | Transactional verification & password-reset emails |
| `BREVO_FROM_EMAIL` | Optional | `noreply@codepulse.dev` | Sender email for Brevo |
| `BREVO_FROM_NAME` | Optional | `CodePulse` | Sender display name |
| `GITHUB_USERNAME` | Optional | `<default-github-handle>` | Optional fallback GitHub handle |
| `GITHUB_CLIENT_ID` | Optional | `<github-oauth-client-id>` | Optional GitHub OAuth support |
| `APP_VERSION` | Optional | `1.2.0` or Git SHA | Exposed on `/health` for failover version parity checks |
| `NODE_ROLE` | Optional | `primary` or `backup` | Node identity reported on `/health` |
| `ENABLE_AUTO_SYNC` | Optional | `true` (primary) / `false` (backup) | Prevents duplicate background cron syncs on standby nodes |
| `TURSO_DATABASE_URL` | Optional | `libsql://<db>-<org>.turso.io` | Enables shared Turso/libSQL embedded replica sync (requires `libsql` package) |
| `TURSO_AUTH_TOKEN` | Optional | `<turso-auth-token>` | Auth token for Turso/libSQL sync |
| `TURSO_SYNC_INTERVAL_SEC` | Optional | `30` | Embedded replica sync interval in seconds |
