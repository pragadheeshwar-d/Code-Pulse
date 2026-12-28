# Phase 7 — Two-Process Cross-Server Verification

## 1. Independent OS Process Verification (`backend/tests/phase7_super_admin.test.ts`)

Verified against a shared isolated PostgreSQL instance across two independent OS child processes:

- **Institution Suspension & Personal Data Preservation**:
  - When a Super Admin suspends an institution via Process A (`PATCH /api/admin/institutions/:id/lifecycle`), an independent child process (Process B) sharing the same PostgreSQL database immediately enforces the suspended institution state on institutional routes while preserving the student's personal coding dashboard data.
- **Sync Policy & Two-Server Infrastructure Honesty**:
  - Verified `GET /api/admin/infrastructure/servers` reports the active local backend (`codepulse`) and marks `codepulse1` as `UNKNOWN` rather than fabricating remote server health prior to Phase 8 provider capability verification.
- **Cross-Process Sync & Fencing**:
  - Also verified in `backend/tests/phase4_sync_engine.test.ts` (`6/6` passed): two independent OS processes sharing PostgreSQL enforce shared cooldowns, daily quotas, and stale-worker durable write fencing (`claimGeneration`).
