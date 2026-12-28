# 00 — Phase 2 Baseline

- **Branch / Commit**: `main` @ `300dbf0` + Phase 1 & pre-existing user changes preserved
- **PostgreSQL Baseline**: 13 migrations (`001`–`013`), 56 tables -> upgraded to **14 migrations (`001`–`014`)**
- **SQLite Baseline**: 46 tables in `database/migrations/*.sql` (isolated to dev/test fixtures only; disabled in production)
