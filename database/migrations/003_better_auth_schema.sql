-- Migration 003: Better Auth core tables and synchronization triggers
-- Compatible with SQLite 3 / WAL / node:sqlite / Cloudflare D1 / LibSQL

-- 1. Better Auth User Table
CREATE TABLE IF NOT EXISTS "user" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL DEFAULT 0,
  "image" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

-- 2. Better Auth Session Table
CREATE TABLE IF NOT EXISTS "session" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "expiresAt" TEXT NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);

-- 3. Better Auth Account Table (OAuth & Credentials)
CREATE TABLE IF NOT EXISTS "account" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" TEXT,
  "refreshTokenExpiresAt" TEXT,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

-- 4. Better Auth Verification Table (Email Verification & Password Reset Tokens)
CREATE TABLE IF NOT EXISTS "verification" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" TEXT NOT NULL,
  "createdAt" TEXT,
  "updatedAt" TEXT
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_session_token ON "session"(token);
CREATE INDEX IF NOT EXISTS idx_session_user_id ON "session"(userId);
CREATE INDEX IF NOT EXISTS idx_account_user_id ON "account"(userId);
CREATE INDEX IF NOT EXISTS idx_account_provider_account ON "account"(providerId, accountId);
CREATE INDEX IF NOT EXISTS idx_verification_identifier ON "verification"(identifier);

-- Synchronization Triggers: Sync Better Auth "user" -> CodePulse "users"
-- This guarantees existing relational constraints (platform_accounts, goals, settings)
-- continue working seamlessly with the same user ID.
CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_insert
AFTER INSERT ON "user"
BEGIN
  INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
  VALUES (NEW.id, NEW.name, NEW.email, NEW.createdAt, NEW.updatedAt);

  INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
  VALUES ('set_' || NEW.id, NEW.id, '12h', 'dark', 1, NEW.createdAt);
END;

CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_update
AFTER UPDATE ON "user"
BEGIN
  UPDATE users
  SET name = NEW.name,
      email = NEW.email,
      updated_at = NEW.updatedAt
  WHERE id = NEW.id;
END;

-- Sync any pre-existing users into Better Auth "user" table (e.g. user_default)
INSERT OR IGNORE INTO "user" (id, name, email, "emailVerified", image, "createdAt", "updatedAt")
SELECT 
  id, 
  name, 
  COALESCE(email, id || '@codepulse.local'), 
  1, 
  NULL, 
  created_at, 
  updated_at
FROM users;
