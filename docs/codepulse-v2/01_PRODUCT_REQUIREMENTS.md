# 01 — Product Requirements & Gap Analysis

## 1. Product Scope Summary
- **Three Primary Portals**: Student/Public Portal, Professor Portal (with Institution Admin permission level), Super Admin Portal.
- **Six Coding Platforms**: LeetCode, CodeChef, Codeforces, GeeksforGeeks, AtCoder, GitHub.
- **Institutional Education**: Enrollment (direct, approval, invite), departments, batches, courses, modules, coding assignments, and evidence-based automatic evaluation.
- **Infrastructure**: Vercel Frontend -> Stable API Router -> Two Alternating InstaBox Backends (`codepulse`, `codepulse1`) -> Neon PostgreSQL.

## 2. Feature Gap Classification (Verified vs. Current Repo)

| Feature Area | Classification | Current Evidence |
|---|---|---|
| Auth (Registration, Login, Reset, Verify) | **Broken / Partial** | Better Auth + Brevo exist; legacy `/login` skips `emailVerified` (`F-008`), weak 6-char min (`F-009`), `better-auth` High CVE (`F-004`). |
| Google OAuth | **Implemented (Unverified)** | Configured in `auth.ts` & `GoogleButton.tsx`; requires staging/prod OAuth credentials for live verification. |
| Student Dashboard, Analytics, Heatmaps | **Broken** | UI & services exist, but `GET /api/stats`, `/api/profile`, `/api/users` leak `user_default` anonymously (`F-001`). |
| Platform Connection & Verification | **Complete and Verified** | 6 integrations + SSRF protection + AtCoder verifier (16/16 pass). |
| Controlled Sync Engine | **Broken / Partial** | Lease fencing & dedup exist; unawaited `processSyncJob` crashes on pool end (`F-002`); `SYNC_JOB_PLATFORMS` omits `codeforces` & `codechef`; cooldowns/daily quotas missing. |
| Institution Enrollment | **Partially Implemented** | `institutions`, `institution_members`, `join_requests`, `student_invites` exist; code rotation/usage limits/rate-limiting need hardening. |
| Departments Management | **Partially Implemented** | `department` string column exists on `batches`/`institution_members`; dedicated `departments` management & analytics missing. |
| Courses & Course Modules | **Missing** | Practice Hub tables exist in SQLite/PG, but institutional `courses`, `course_modules`, `course_assignments` do not exist. |
| Assignments & Auto-Evaluation | **Partially Implemented** | `assignments` & `assignment_problems` exist; evidence-based evaluation engine & start dates missing. |
| Professor Portal & CSV Export | **Implemented (Needs Hardening)** | 8 professor pages & `/api/professor/*` exist; needs courses, departments, announcements, and cache-first summaries. |
| Super Admin Portal | **Partially Implemented** | Institution CRUD & `/api/admin/metrics` exist; lacks user/role management, sync queue/server alternation UI, and global config UI. |
| Two-Server Alternation & Router | **Requires Redesign** | `gateway-worker/` & `deploy.yml` exist but conflict with `app.ts`/`server.ts` single-instance mode and require provider approval. |
