# Phase 7.2 — Recovery Codes & Sensitive-Action Reauthentication

- **Recovery Codes**:
  - Single-use encrypted backup codes managed by Better Auth `twoFactor`.
  - Reuse of consumed backup code is rejected; `POST /api/admin/mfa/backup-codes/regenerate` (protected by `requireRecentReauth`) invalidates prior codes.
  - Operator-controlled `POST /api/admin/mfa/reset` (protected by `requireRecentReauth`) rejects self-reset and last-active-Super-Admin reset, revokes all target sessions + `session_mfa_assurance`, and logs `ADMIN_MFA_RESET`.
- **Sensitive-Action Reauthentication**:
  - Configurable `ADMIN_REAUTH_TTL_SECONDS` (default `900`s) enforced by `requireRecentReauth` against `session_mfa_assurance.reauthenticated_at`.
  - Applied to institution lifecycle, user suspend/restore, session revocation, safe role changes, admin assignment/removal, configuration updates, backup-code regeneration, and MFA reset.
