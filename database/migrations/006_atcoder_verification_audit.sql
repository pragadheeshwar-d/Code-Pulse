-- Migration 006: AtCoder Hybrid Verification Audit & Challenge Lifecycle Status
-- Adds challenge lifecycle status and structured verification audit events.

ALTER TABLE verification_challenges ADD COLUMN status TEXT NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS verification_audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id TEXT,
  platform TEXT NOT NULL,
  username TEXT NOT NULL,
  outcome TEXT NOT NULL,
  http_status INTEGER,
  request_id TEXT,
  latency_ms INTEGER,
  error_category TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_verif_audit_user ON verification_audit_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verif_audit_challenge ON verification_audit_events(challenge_id);
