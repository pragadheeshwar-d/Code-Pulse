# Phase 7.2 — Browser Journey Coverage Matrix (All 25 Portal + 7 MFA Journeys)

| Portal | Journey | Test File & Case | Execution Result |
|---|---|---|---|
| Student (1) | Registration, verification, onboarding, platform, goals, logout | `codepulse-v2.spec.ts` Test 1 + `phase5_student_portal.test.ts` | PASS |
| Student (2) | Institution enrollment & authorized campus access | `codepulse-v2.spec.ts` Test 2 + `phase5_student_portal.test.ts` | PASS |
| Student (3) | Sync progress, cooldown & quota | `codepulse-v2.spec.ts` Test 1 + `phase4_sync_engine.test.ts` | PASS |
| Student (4) | Public profile privacy (`/u/:handle`, `PATCH /api/settings/visibility`) | `codepulse-v2.spec.ts` Test 1 | PASS |
| Student (5) | Browser cache & account-switch isolation | `codepulse-v2.spec.ts` Test 1 | PASS |
| Student (6) | Institution membership revocation | `codepulse-v2.spec.ts` Test 3 + `phase5_student_portal.test.ts` | PASS |
| Professor (1–9) | Institution admin, student monitoring, departments, courses, assignments, auto/manual evaluation, cross-inst isolation, revocation, announcements & CSV export | `codepulse-v2.spec.ts` Test 2 (all routes + responsive `360px`–`1920px`) + `phase6_professor_courses_eval.test.ts` | PASS |
| Super Admin (1–10) | Login/logout, institutions, professors, user & inst suspend/restore, sync ops, audit/export, unauthorized rejection, config/cache, announcements | `codepulse-v2.spec.ts` Tests 2–3 + `mfa.spec.ts` + `phase7_super_admin.test.ts` | PASS |
| MFA (A–F) | First-time enrollment, returning TOTP login, direct bypass block, recovery codes + reuse reject, step-up reauth, session revocation | `mfa.spec.ts` | PASS |
| MFA (G) | Ordinary Student & Professor regression | `codepulse-v2.spec.ts` Tests 1 & 2 | PASS |
