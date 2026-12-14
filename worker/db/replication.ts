import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types';

export type ReplicationOperation = 'insert' | 'update' | 'delete' | 'custom';

export interface ReplicationContext {
  sourceNodeId: string;
  targetNodeId: string;
  leadershipEpoch: number;
  fencingTokenHash: string;
  schemaVersion?: number;
}

export interface ReplicationEvent {
  transactionId: string;
  operationType: ReplicationOperation;
  entityType: string;
  entityId: string;
  payload: unknown;
  schemaVersion: number;
}

export interface D1MutationBatch {
  applicationStatements: D1PreparedStatement[];
  event: ReplicationEvent;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, Object.keys((value || {}) as object).sort());
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function initializeReplicationSchema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS replication_outbox (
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
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_d1_replication_pending
      ON replication_outbox(replication_status, sequence_number)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS replication_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      applied_sequence INTEGER NOT NULL DEFAULT 0,
      schema_version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`INSERT OR IGNORE INTO replication_state (id, updated_at)
      VALUES (1, datetime('now'))`)
  ]);
}

export async function withD1ReplicatedBatch(
  db: D1Database,
  context: ReplicationContext,
  mutation: D1MutationBatch
): Promise<D1Result<unknown>[]> {
  if (!context.sourceNodeId || !context.targetNodeId || !context.fencingTokenHash || context.leadershipEpoch < 1) {
    throw new Error('WRITE_ADMISSION_REJECTED');
  }
  if (!mutation.event.transactionId || !mutation.event.entityType || !mutation.event.entityId) {
    throw new Error('INVALID_REPLICATION_EVENT');
  }

  await initializeReplicationSchema(db);
  const payload = stableJson(mutation.event.payload);
  const checksum = await sha256Hex(stableJson({
    transactionId: mutation.event.transactionId,
    sourceNodeId: context.sourceNodeId,
    targetNodeId: context.targetNodeId,
    leadershipEpoch: context.leadershipEpoch,
    operationType: mutation.event.operationType,
    entityType: mutation.event.entityType,
    entityId: mutation.event.entityId,
    payload: mutation.event.payload,
    schemaVersion: mutation.event.schemaVersion
  }));
  const statements = [
    ...mutation.applicationStatements,
    db.prepare(`INSERT INTO replication_outbox (
      transaction_id, source_node_id, target_node_id, leadership_epoch,
      fencing_token_hash, operation_type, entity_type, entity_id, payload,
      payload_checksum, schema_version, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
      .bind(
        mutation.event.transactionId,
        context.sourceNodeId,
        context.targetNodeId,
        context.leadershipEpoch,
        context.fencingTokenHash,
        mutation.event.operationType,
        mutation.event.entityType,
        mutation.event.entityId,
        payload,
        checksum,
        mutation.event.schemaVersion
      )
  ];

  return db.batch(statements);
}

export async function listPendingD1Events(db: D1Database, limit = 100): Promise<unknown[]> {
  const { results } = await db.prepare(`
    SELECT * FROM replication_outbox
    WHERE replication_status = 'pending'
    ORDER BY sequence_number ASC LIMIT ?
  `).bind(Math.max(1, Math.min(limit, 1000))).all();
  return results;
}
