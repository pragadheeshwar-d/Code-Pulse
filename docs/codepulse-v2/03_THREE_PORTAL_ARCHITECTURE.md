# 03 — Three-Portal Architecture

CodePulse V2 enforces **exactly three primary portals**—no fourth portal is permitted. Institution Admin is implemented as an elevated permission tier within Portal 2 (Professor Portal).

```mermaid
flowchart TB
  Auth["Better Auth + RBAC Guard"] --> P1["Portal 1: Student / Public Portal\n(All Registered Users + Public Profiles)"]
  Auth --> P2["Portal 2: Professor Portal\n(professor + institution_admin permission tier)"]
  Auth --> P3["Portal 3: Super Admin Portal\n(super_admin only)"]

  P1 --> P1M["Dashboard, 6 Platforms, Analytics, Goals,\nGlobal/Campus Leaderboards, Enrollment,\nCourses, Assignments, Settings"]
  P2 --> P2M["Institution Overview, Departments, Batches,\nStudents, Courses & Modules, Assignments,\nEvaluation, Reports/CSV, Announcements"]
  P3 --> P3M["Global Dashboard, Institutions, Codes,\nProfessor Auth, Users/Roles, Sync Queues,\nServer Alternation, DB/Cache Metrics, Audit Logs"]
```

## Portal Boundaries & Data Isolation
- **Portal 1**: Anonymous visitors see only landing/auth pages, global public leaderboard (privacy-filtered), and explicitly published `/@handle` profiles. All personal APIs require `requireAuth`.
- **Portal 2**: Strictly scoped by `institution_members` (`status = 'active'`) via `resolveAuthorizedInstitution()`. Institution Admins can manage departments, codes, and professor invitations within their own institution only.
- **Portal 3**: Global scope (`requireRole('super_admin')`). All mutations logged to `audit_logs`.
