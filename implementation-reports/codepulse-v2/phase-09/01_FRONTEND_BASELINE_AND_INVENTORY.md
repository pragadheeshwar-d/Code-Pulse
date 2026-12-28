# Phase 9 — Stage 9.3: Frontend Baseline & Complete Inventory

- **Date**: 2026-12-27
- **Source Root**: `frontend/src/` (`92` TypeScript/CSS files)

## 1. Baseline Build & Bundle Metrics (Before Phase 9 Optimization)

Measured from `npm run build` (`vite v6.4.6`):
- `dist/index.html`: `1.11 kB` (gzip `0.59 kB`)
- `dist/assets/index-*.css`: `92.53 kB` (gzip `16.51 kB`)
- `dist/assets/index-*.js`: **`326.83 kB`** (gzip `89.43 kB`) — bloated by eager imports of `DashboardPage`, `ProfilePage` (static `deriveUsernameHandle` import causing duplicate chunk warning), `AuthModal`, `ConnectModal`, `CreateGoalModal`, `PlatformDetailModal`, `CommandPalette`, `KeyboardShortcutsModal`, and `SuperAdminMfaGate`.
- `dist/assets/charts-vendor-*.js`: **`569.04 kB`** (gzip `159.58 kB`) — `recharts` pulled into initial dashboard route.
- `dist/assets/icons-vendor-*.js`: `56.29 kB` (gzip `12.67 kB`).

## 2. Inventory & Classification

### Shell, Routing & Core Infrastructure
| File / Area | Classification | Findings |
|---|---|---|
| `App.tsx` (`1,674` lines) | Oversized / Working but needs decomposition | Eagerly imports `DashboardPage`, `ProfilePage` (`deriveUsernameHandle`), and 7 modal components; inline landing page; missing skip-to-content link. |
| `Sidebar.tsx` (`657` lines) | Working and consistent | Supports Student, Professor, and Super Admin portals + collapsible desktop rail + mobile drawer. Needs `aria-current="page"` consistency and clean keyboard focus. |
| `Header.tsx` (`386` lines) | Working and consistent | Displays sync eligibility, local cooldown countdown, theme toggle, command palette trigger, profile menu. |
| `ErrorBoundary.tsx` | Working | Wraps app; should also wrap lazy route `<Suspense>` boundaries cleanly. |
| `utils/theme.tsx` | Working | Light/dark theme persistence. |
| `utils/browserCache.ts` | Working | L1 IndexedDB/memory cache with logout/account-switch isolation. |

### Pages Across Three Portals
| Portal | Pages | Classification | Key Phase 9 Improvements Needed |
|---|---|---|---|
| Public & Auth | Landing (inline in `App.tsx`), `auth/*`, `CodePulseCardPage` | Working but inconsistent | Extract `LandingView` from `App.tsx` for fast initial load; ensure clean semantic headings & WCAG AA contrast; remove any unused eager chunks. |
| Student / Public | `DashboardPage`, `PlatformsPage`, `ProblemsPage`, `AnalyticsPage`, `ActivityPage`, `ContestsPage`, `GoalsPage`, `LeaderboardPage`, `ProfilePage`, `GitHubPage`, `CampusDashboardPage`, `CampusLeaderboardPage`, `StudentCoursesPage`, `StudentAssignmentsPage`, `NotificationsPage`, `SettingsPage` | Working; inconsistent primitives & duplicated card/empty/loading markup | Consolidate reusable UI primitives (`ui/` kit: `Button`, `Badge`, `Card`, `DataTable`, `EmptyState`, `ErrorState`, `FilterBar`, `Pagination`, `Skeleton`, `ConfirmDialog`); lazy-load `DashboardPage` & `ProfilePage` cleanly; fix `ProfilePage` static import warning. |
| Professor | `ProfessorOverviewPage`, `ProfessorStudentsPage`, `ProfessorDepartmentsPage`, `ProfessorBatchesPage`, `ProfessorCoursesPage`, `ProfessorAssignmentsPage`, `ProfessorEvaluationsPage`, `ProfessorLeaderboardPage`, `ProfessorAnalyticsPage`, `ProfessorAnnouncementsPage`, `ProfessorReportsPage`, `ProfessorSettingsPage` | Working; repeated inline table/filter/card styles | Adopt shared `ui/` primitives, consistent responsive tables, and clean empty/error states while preserving server-side pagination and CSV formula-injection safety. |
| Super Admin | `AdminDashboardPage`, `AdminInstitutionsPage`, `AdminUsersPage`, `AdminOperationsPage`, `AdminSecurityAuditPage`, `AdminConfigurationPage`, `AdminSystemHealthPage` | Working; inline modal/table patterns | Adopt shared `ui/` primitives, confirmation dialogs for sensitive operations, and verify `AdminOperationsPage` Phase 8 clarity. |

## 3. Prioritized Remediation Plan

1. **Design System & Reusable `components/ui/` Kit** (Stages 9.5–9.6): Semantic tokens in `index.css`, accessible `Button`, `Badge`, `Card`, `Input`, `Select`, `Tabs`, `DataTable`, `Pagination`, `FilterBar`, `EmptyState`, `ErrorState`, `Skeleton`, `ConfirmDialog`, `Modal`.
2. **React Architecture & Bundle Optimization** (Stages 9.29–9.30): Extract `deriveUsernameHandle` into `utils/profile.ts` (eliminating `ProfilePage` static import warning), lazy-load `DashboardPage`, `LandingPage`, and all 7 modals in `App.tsx`, and add `<a href="#main-content">` skip-navigation link.
3. **Portal Polish & Accessibility** (Stages 9.7–9.27): Wire reusable UI primitives into Student, Professor, and Super Admin views, add `aria-label`/`aria-current`/table captions, and verify with `@axe-core/playwright` + responsive checks (`320px`–`1920px`).
