# 04 — Institution Enrollment System

## 1. Existing Schema Reuse
Reuses existing PostgreSQL tables (`institutions`, `institution_members`, `join_requests`, `student_invites`, `batches`, `audit_logs`) without creating duplicate tables. Adds columns/indexes as needed for `join_code_max_uses`, `join_code_uses`, `roll_number`, and rate-limiting.

## 2. Enrollment Workflow

```mermaid
sequenceDiagram
  actor S as Student
  participant FE as Profile -> Institution
  participant API as Backend API
  participant DB as Neon PostgreSQL

  S->>FE: Enter Institution Code + Academic Info
  FE->>API: POST /api/enrollment/validate-code (Rate-Limited)
  API->>DB: Verify code active, not expired, under usage limit
  DB-->>API: Institution policy (direct / approval / invite)
  API-->>FE: Eligibility & required fields
  S->>FE: Submit enrollment
  FE->>API: POST /api/enrollment/request
  alt Direct Enrollment
    API->>DB: Insert institution_members (status='active') + audit_log
  else Approval Required
    API->>DB: Insert join_requests (status='pending') + audit_log
  end
```

## 3. Edge-Case Rules
- **Duplicate Membership**: Enforced by `UNIQUE(institution_id, user_id)` on `institution_members`; active multi-institution membership blocked unless prior membership is `left`/`removed`.
- **Institution Transfer / Removal**: Marks prior `institution_members.status = 'transferred'` or `'removed'`, preserving historical `stat_snapshots`, `user_problems`, and `audit_logs`.
- **Suspension / Revocation**: Suspending an institution or revoking a professor invalidates L2/L1 caches via version bump and immediately blocks Portal 2 access.
