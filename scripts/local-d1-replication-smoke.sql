CREATE TABLE IF NOT EXISTS replication_outbox (
  sequence_number INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL UNIQUE,
  source_node_id TEXT NOT NULL,
  target_node_id TEXT NOT NULL,
  leadership_epoch INTEGER NOT NULL,
  fencing_token_hash TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  payload_checksum TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  replication_status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS replication_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  applied_sequence INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ownership_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  holder_node_id TEXT,
  leadership_epoch INTEGER NOT NULL DEFAULT 0,
  fencing_token_hash TEXT,
  lease_expires_at INTEGER,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO replication_state (id, updated_at) VALUES (1, datetime('now'));
INSERT OR IGNORE INTO ownership_state (id, updated_at) VALUES (1, datetime('now'));
INSERT OR IGNORE INTO replication_outbox (
  transaction_id, source_node_id, target_node_id, leadership_epoch,
  fencing_token_hash, operation_type, entity_type, entity_id, payload,
  payload_checksum, schema_version, created_at
) VALUES ('local-smoke-1', 'local-worker', 'local-peer', 1, 'hash', 'custom', 'smoke', '1', '{}', 'checksum', 1, datetime('now'));
