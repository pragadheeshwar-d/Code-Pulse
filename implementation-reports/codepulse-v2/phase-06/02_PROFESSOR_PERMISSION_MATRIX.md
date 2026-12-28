# 02 — Professor & Institution Admin Permission Matrix (D-05)

- **Three Primary Portals Preserved**: Student/Public Portal, Professor Portal (with Institution Admin permission tier), Super Admin Portal.
- **Permission Tier Enforcement** (`backend/src/routes/phase6.routes.ts`):
  - `professor`: view/monitor authorized students, manage courses/modules/resources, run evidence-based evaluation, perform auditable manual evaluations, publish announcements, view scoped dashboard summary.
  - `admin` / `institution_admin`: all professor actions plus create/archive departments & sections, rotate/revoke enrollment codes, update student membership status/department/section, assign/remove professor scopes.
  - `super_admin`: platform-wide authority across institutions.
- **Cross-Institution Isolation**: Non-super-admin callers must hold an active `institution_members` row for the target institution; mismatches return `403 Cross-institution access denied.` or `404`.
