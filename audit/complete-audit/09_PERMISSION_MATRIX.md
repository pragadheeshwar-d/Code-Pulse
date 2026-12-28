# 09 — Permission Matrix

| Endpoint / Resource | Anonymous | Student (Auth) | Professor | Institution Admin | Super Admin | Enforcement Mechanism |
|---|---|---|---|---|---|---|
| `GET /health*` | Allow | Allow | Allow | Allow | Allow | Public |
| `POST /api/auth/register`, `/login` | Allow | Allow | Allow | Allow | Allow | Public + `authLimiter` |
| `GET /api/auth/me` | Deny (401) | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | `requireAuth` |
| `GET /api/profile`, `/stats`, `/platforms`, `/goals`, `/users` | **LEAK (200 `user_default`)** | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | **`resolveAuth` only (DEFECT P0)** |
| `PATCH /api/profile`, `POST /api/sync`, `POST/DELETE /api/goals` | Deny (401) | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | `requireAuth` |
| `GET /api/leaderboard/global`, `/monthly`, etc. | Allow (Public) | Allow | Allow | Allow | Allow | `resolveAuth` (privacy-filtered) |
| `GET /api/leaderboard/friends`, `/me` | Deny (401) | Allow (Self) | Allow (Self) | Allow (Self) | Allow (Self) | `requireAuth` |
| `GET/POST /api/enrollment/*`, `/campus/*`, `/assignments*` | Deny (401) | Allow (Own Inst) | Allow | Allow | Allow | `requireAuth` + membership check |
| `GET/POST/PATCH /api/professor/*` | Deny (401) | Deny (403) | Allow (Own Inst) | Allow (Own Inst) | Allow (Any Inst) | `requireAuth` + `requireRole('professor','admin','super_admin')` + `resolveAuthorizedInstitution()` |
| `GET/POST/PATCH /api/admin/institutions*` | Deny (401) | Deny (403) | Deny (403) | Deny (403) | Allow | `requireAuth` + `requireRole('super_admin')` |
| `GET /api/admin/metrics` | Deny (401) | Deny (403) | Deny (403) | Deny (403) | Allow | `requireAuth` + `requireRole('super_admin')` + `metricsLimiter` |
