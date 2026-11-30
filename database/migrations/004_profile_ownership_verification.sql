-- Migration 004: Profile Ownership Verification
-- Adds ownership verification columns to platform_accounts and creates verification_challenges table

-- 1. Extend platform_accounts with verification tracking
ALTER TABLE platform_accounts ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE platform_accounts ADD COLUMN verified_at TEXT;

-- 2. Create verification_challenges table for cryptographically secure challenge-response
CREATE TABLE IF NOT EXISTS verification_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  username TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  token_preview TEXT NOT NULL,
  expected_field TEXT NOT NULL,
  instructions TEXT NOT NULL,
  profile_url TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

-- 3. Indexes for rapid lookups and security
CREATE INDEX IF NOT EXISTS idx_challenges_user_platform ON verification_challenges(user_id, platform);
CREATE INDEX IF NOT EXISTS idx_challenges_platform_username ON verification_challenges(platform, username);
CREATE INDEX IF NOT EXISTS idx_challenges_expires ON verification_challenges(expires_at);

-- 4. Unique index preventing one external account from being verified by multiple CodePulse users
CREATE UNIQUE INDEX IF NOT EXISTS idx_verified_platform_account ON platform_accounts(platform, username) WHERE is_verified = 1;
