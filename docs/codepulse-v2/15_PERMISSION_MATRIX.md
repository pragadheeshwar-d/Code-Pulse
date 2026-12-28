# 15 — Permission Matrix

| Resource / Action | Anonymous | Auth Student | Enrolled Student | Professor | Institution Admin | Super Admin | Internal / Router |
|---|---|---|---|---|---|---|---|
| Landing, Auth, Public Global Leaderboard | Allow | Allow | Allow | Allow | Allow | Allow | Allow |
| Explicitly Public `/@handle` Profile | Allow | Allow | Allow | Allow | Allow | Allow | — |
| Personal Dashboard, Stats, Goals, Sync (`GET`/`POST`) | **Deny (401)** | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | — |
| Institution Enrollment (`validate-code`, `request`) | Deny (401) | Allow | Allow | Allow | Allow | Allow | — |
| Campus Dashboard, Courses, Assignments | Deny (401) | Deny (403) | Allow (Own Inst) | Allow (Own Inst) | Allow (Own Inst) | Allow | — |
| Professor Monitoring, Courses, Assignments, CSV | Deny (401) | Deny (403) | Deny (403) | Allow (Own Inst) | Allow (Own Inst) | Allow (Any) | — |
| Institution Codes, Dept/Prof Management | Deny (401) | Deny (403) | Deny (403) | Limited | Allow (Own Inst) | Allow (Any) | — |
| Global Institutions, Users/Roles, Alternation, Metrics | Deny (401) | Deny (403) | Deny (403) | Deny (403) | Deny (403) | Allow | — |
| Router `/_ops/*` & Origin Signature | Deny | Deny | Deny | Deny | Deny | Via Admin API | HMAC / Ops Token |
