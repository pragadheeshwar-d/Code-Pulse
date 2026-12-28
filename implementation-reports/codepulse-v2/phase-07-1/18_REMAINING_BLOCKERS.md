# Phase 7.1 — Remaining Blockers

## 1. Local Release Security Blocker

1. **Super Admin MFA / TOTP Enforcement (Stage 7.1.13)**:
   - `backend/src/auth/auth.ts` and the frontend do not currently configure or enforce TOTP/MFA (`twoFactor` plugin is not enabled).
   - Per Stage 7.1.13, this is explicitly classified as a **Release Security Blocker** and is not silently waived.

## 2. Pending External Verification (Requires Live Credentials / Phase 8 Authorization)

- Live Google OAuth end-to-end login against Google production endpoints.
- Live 6-platform scraping/API sync against LeetCode, CodeChef, Codeforces, GeeksforGeeks, AtCoder, and GitHub.
- Phase 8 provider capability verification (`codepulse1` InstaBox server health & 7-hour alternation).
