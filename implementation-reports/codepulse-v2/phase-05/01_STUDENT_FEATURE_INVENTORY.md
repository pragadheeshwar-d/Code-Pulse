# 01 — Student Feature Inventory

| Feature | Status | Notes |
|---|---|---|
| Dashboard (`DashboardPage`) | COMPLETE | Consolidated `/api/dashboard/summary`, L1 IndexedDB cache, GitHub separated from solved totals |
| Platforms (`PlatformsPage`) | COMPLETE | All 6 platforms, cooldown/quota display, per-platform sync job progress |
| Analytics, Activity, Contests, Goals | COMPLETE | Real stored snapshots, bounded queries, GitHub separated |
| Global Leaderboard & Public Profile | COMPLETE | Privacy-enforced, cache version invalidation on visibility change |
| Institution Enrollment (`CampusDashboardPage`) | COMPLETE | D-04 direct enrollment (`POST /api/enrollment/join`) with transactional code controls |
| Campus Leaderboard | COMPLETE | Strictly institution-scoped, privacy-checked, paginated (`500` students in `10.71 ms`) |
| Onboarding (`OnboardingBanner`) | COMPLETE | Persistent `GET/PATCH /api/student/onboarding`, skippable |
| Notifications (`NotificationsPage`) | COMPLETE | Persistent `notifications` table, unread count, mark read / mark all read |
| Student Courses (`StudentCoursesPage`) | PARTIAL (Phase 6 boundary) | Membership-scoped view with honest Phase 6 authoring notice |
| Assignments (`StudentAssignmentsPage`) | PARTIAL (Phase 6 boundary) | Membership-scoped list; evidence-based evaluator arrives in Phase 6 |
| Error Handling (`ErrorBoundary`) | COMPLETE | Root React ErrorBoundary around lazy routes |
