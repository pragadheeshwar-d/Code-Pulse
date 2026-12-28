# 00 — CodePulse V2 Product Vision

## 1. Strategic Direction
CodePulse V2 transforms the existing competitive programming tracker into a **Student Coding Progress Tracking, Institutional Monitoring, and Coding Education Management Platform**.

## 2. Core Objectives
1. **Independent Student Tracking**: Any registered student can track coding progress across LeetCode, CodeChef, Codeforces, GeeksforGeeks, AtCoder, and GitHub without institutional affiliation.
2. **Institutional Monitoring**: Authorized professors and institution administrators monitor enrolled students, departments, batches, courses, and assignments strictly scoped to their own institutions.
3. **Ecosystem Administration**: Super administrators manage institutions, enrollment codes, professor authorization, global configuration, synchronization queues, server alternation, and audit logs.
4. **Snapshot-First, Cache-First Efficiency**: Coding statistics are served from L1 browser caches, L2 bounded backend caches, and L3 Neon PostgreSQL snapshots—never triggering external platform fetches on dashboard or profile views.
5. **High Availability via Two-Server Alternation**: Two identical InstaBox backend servers (`codepulse` and `codepulse1`) alternate active/standby traffic against a single authoritative Neon PostgreSQL database behind a stable API router.
