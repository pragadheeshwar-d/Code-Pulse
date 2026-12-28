# 00 — Phase 5 Residual Verification & Fixes

- **CSV Formula Injection Fixed**: Replaced unescaped CSV line construction in `backend/src/routes/portal.routes.ts` (`GET /api/professor/reports?format=csv`) with `escapeCsvCell()` from `backend/src/services/evaluation.service.ts` (neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r` and escaping double quotes).
- **Student Course Integration Updated**: `frontend/src/pages/StudentCoursesPage.tsx` now consumes real published courses from `GET /api/student/courses/v6`.
- **Two-Process & Tenant Isolation Verified**: Confirmed cross-institution access denial, membership revocation, and cross-process announcement/evaluation consistency in `backend/tests/phase6_professor_courses_eval.test.ts`.
- **Pending External/Manual Checks**: Automated Playwright browser E2E journeys and live Google OAuth / coding-platform verification remain pending in this environment.
