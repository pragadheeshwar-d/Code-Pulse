-- CodePulse D1 Database Reset Script
-- Safely truncates all application data while preserving schema and table structures

PRAGMA foreign_keys = OFF;

DELETE FROM "session";
DELETE FROM "account";
DELETE FROM "verification";
DELETE FROM "user";
DELETE FROM user_settings;
DELETE FROM platform_accounts;
DELETE FROM stat_snapshots;
DELETE FROM activity_records;
DELETE FROM problems;
DELETE FROM user_problems;
DELETE FROM goals;
DELETE FROM contests;
DELETE FROM contest_results;
DELETE FROM sync_logs;
DELETE FROM platform_topics;
DELETE FROM users;

PRAGMA foreign_keys = ON;
