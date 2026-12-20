import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { assertWriteAuthority } from './ownership.js';

export interface ReplicationContext {
  nodeId: string;
  leadershipEpoch: number;
  fencingToken?: string;
  schemaVersion?: number;
}

export function getReplicationContext(): ReplicationContext {
  return {
    nodeId: process.env.NODE_ID || process.env.REPLICATION_NODE_ID || process.env.HOSTNAME || 'local-node',
    leadershipEpoch: Number(process.env.REPLICATION_LEADERSHIP_EPOCH || 0),
    fencingToken: process.env.REPLICATION_FENCING_TOKEN,
    schemaVersion: Number(process.env.REPLICATION_SCHEMA_VERSION || 1)
  };
}

export interface OutboxEvent {
  transactionId: string;
  sourceNodeId: string;
  leadershipEpoch: number;
  sequenceNumber: number;
  operationType: 'insert' | 'update' | 'delete' | 'custom';
  entityType: string;
  entityId: string;
  payload: unknown;
  schemaVersion: number;
}

export interface StoredOutboxRow {
  id: number;
  transaction_id: string;
  source_node_id: string;
  leadership_epoch: number;
  sequence_number: number;
  operation_type: 'insert' | 'update' | 'delete' | 'custom';
  entity_type: string;
  entity_id: string;
  payload: string;
  payload_checksum: string;
  schema_version: number;
  created_at: string;
  replication_status: string;
  acknowledged_at: string | null;
}

export interface DurableRetryState {
  retry_count: number;
  next_retry_at: string | null;
  last_error: string | null;
  last_attempt_at: string | null;
  last_wake_result: string | null;
  last_wake_at: string | null;
  updated_at: string;
}

type OutboxCommitListener = (info: { transactionId: string; sequenceNumber: number; entityType: string }) => void;
const outboxCommitListeners = new Set<OutboxCommitListener>();

export function onOutboxCommit(listener: OutboxCommitListener): () => void {
  outboxCommitListeners.add(listener);
  return () => {
    outboxCommitListeners.delete(listener);
  };
}

export function initializeReplicationSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS replication_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      next_sequence INTEGER NOT NULL DEFAULT 1,
      applied_sequence INTEGER NOT NULL DEFAULT 0,
      leadership_epoch INTEGER NOT NULL DEFAULT 0,
      schema_version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO replication_state (id, updated_at) VALUES (1, datetime('now'));

    CREATE TABLE IF NOT EXISTS replication_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT NOT NULL UNIQUE,
      source_node_id TEXT NOT NULL,
      leadership_epoch INTEGER NOT NULL,
      sequence_number INTEGER NOT NULL,
      operation_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      payload_checksum TEXT NOT NULL,
      schema_version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      replication_status TEXT NOT NULL DEFAULT 'pending',
      acknowledged_at TEXT,
      UNIQUE(source_node_id, leadership_epoch, sequence_number)
    );
    CREATE INDEX IF NOT EXISTS idx_replication_outbox_pending ON replication_outbox(replication_status, sequence_number);
    CREATE INDEX IF NOT EXISTS idx_replication_outbox_epoch_sequence ON replication_outbox(source_node_id, leadership_epoch, sequence_number);

    CREATE TABLE IF NOT EXISTS replication_applied (
      transaction_id TEXT PRIMARY KEY,
      source_node_id TEXT NOT NULL,
      leadership_epoch INTEGER NOT NULL,
      sequence_number INTEGER NOT NULL,
      payload_checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL,
      UNIQUE(source_node_id, leadership_epoch, sequence_number)
    );
    CREATE INDEX IF NOT EXISTS idx_replication_applied_sequence ON replication_applied(source_node_id, leadership_epoch, sequence_number);

    CREATE TABLE IF NOT EXISTS replication_retry_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      retry_count INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      last_error TEXT,
      last_attempt_at TEXT,
      last_wake_result TEXT,
      last_wake_at TEXT,
      updated_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO replication_retry_state (id, updated_at) VALUES (1, datetime('now'));
  `);
}

export function computeReplicationChecksum(body: {
  transactionId: string;
  sourceNodeId: string;
  leadershipEpoch: number;
  sequenceNumber: number;
  operationType: string;
  entityType: string;
  entityId: string;
  payload: unknown;
  schemaVersion: number;
  committedAt: string;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        transactionId: body.transactionId,
        sourceNodeId: body.sourceNodeId,
        leadershipEpoch: body.leadershipEpoch,
        sequenceNumber: body.sequenceNumber,
        operationType: body.operationType,
        entityType: body.entityType,
        entityId: body.entityId,
        payload: body.payload,
        schemaVersion: body.schemaVersion,
        committedAt: body.committedAt
      })
    )
    .digest('hex');
}

export function withReplicatedTransaction<T>(
  db: DatabaseSync,
  context: ReplicationContext,
  event: Omit<OutboxEvent, 'transactionId' | 'sequenceNumber' | 'sourceNodeId' | 'leadershipEpoch'>,
  work: () => T
): T {
  initializeReplicationSchema(db);
  const transactionId = randomUUID();
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    if (process.env.WRITE_AUTHORITY_REQUIRED === 'true' || process.env.NODE_ENV === 'production' || context.fencingToken) {
      // This check is intentionally inside BEGIN IMMEDIATE. Ownership
      // transitions use the same SQLite write lock, so their ordering is
      // serialized with this mutation.
      assertWriteAuthority(db, Date.now(), context.nodeId, context.leadershipEpoch, context.fencingToken);
    }
    const state = db.prepare('SELECT next_sequence, leadership_epoch FROM replication_state WHERE id = 1').get() as {
      next_sequence: number;
      leadership_epoch: number;
    };
    const payload = JSON.stringify(event.payload);
    const sequenceNumber = state.next_sequence;
    const schemaVersion = context.schemaVersion ?? event.schemaVersion ?? 1;
    const effectiveEpoch = Math.max(Number(context.leadershipEpoch || 0), Number(state.leadership_epoch || 0));
    const payloadChecksum = computeReplicationChecksum({
      transactionId,
      sourceNodeId: context.nodeId,
      leadershipEpoch: effectiveEpoch,
      sequenceNumber,
      operationType: event.operationType,
      entityType: event.entityType,
      entityId: event.entityId,
      payload: event.payload,
      schemaVersion,
      committedAt: now
    });
    const result = work();
    db.prepare(
      `INSERT INTO replication_outbox (transaction_id, source_node_id, leadership_epoch, sequence_number, operation_type, entity_type, entity_id, payload, payload_checksum, schema_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      transactionId,
      context.nodeId,
      effectiveEpoch,
      sequenceNumber,
      event.operationType,
      event.entityType,
      event.entityId,
      payload,
      payloadChecksum,
      schemaVersion,
      now
    );
    db.prepare('UPDATE replication_state SET next_sequence = ?, leadership_epoch = ?, updated_at = ? WHERE id = 1').run(
      sequenceNumber + 1,
      effectiveEpoch,
      now
    );
    db.exec('COMMIT');
    for (const listener of outboxCommitListeners) {
      try {
        listener({ transactionId, sequenceNumber, entityType: event.entityType });
      } catch {
        // Never let listener errors affect committed transaction
      }
    }
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  }
}

export function getOutboxEventsAfter(db: DatabaseSync, afterSequence: number, limit = 100): StoredOutboxRow[] {
  initializeReplicationSchema(db);
  return db
    .prepare(
      `SELECT * FROM replication_outbox WHERE sequence_number > ? ORDER BY sequence_number ASC LIMIT ?`
    )
    .all(afterSequence, limit) as unknown as StoredOutboxRow[];
}

export function getPendingOutboxEvents(db: DatabaseSync, limit = 100): StoredOutboxRow[] {
  initializeReplicationSchema(db);
  return db
    .prepare(
      `SELECT * FROM replication_outbox WHERE replication_status != 'acknowledged' ORDER BY sequence_number ASC LIMIT ?`
    )
    .all(limit) as unknown as StoredOutboxRow[];
}

export function markOutboxAcknowledged(db: DatabaseSync, transactionId: string): void {
  initializeReplicationSchema(db);
  db.prepare(
    `UPDATE replication_outbox SET replication_status = 'acknowledged', acknowledged_at = datetime('now') WHERE transaction_id = ?`
  ).run(transactionId);
}

export function markOutboxBatchAcknowledged(db: DatabaseSync, transactionIds: string[]): void {
  if (transactionIds.length === 0) return;
  initializeReplicationSchema(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const stmt = db.prepare(
      `UPDATE replication_outbox SET replication_status = 'acknowledged', acknowledged_at = datetime('now') WHERE transaction_id = ?`
    );
    for (const txId of transactionIds) {
      stmt.run(txId);
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve error */ }
    throw error;
  }
}

export function getPendingOutboxCount(db: DatabaseSync): number {
  initializeReplicationSchema(db);
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM replication_outbox WHERE replication_status != 'acknowledged'")
    .get() as { count: number };
  return Number(row?.count ?? 0);
}

export function getRetryState(db: DatabaseSync): DurableRetryState {
  initializeReplicationSchema(db);
  return db.prepare('SELECT * FROM replication_retry_state WHERE id = 1').get() as unknown as DurableRetryState;
}

export function recordRetryFailure(
  db: DatabaseSync,
  errorMessage: string,
  nextRetryAtIso: string | null,
  wakeResult?: string
): DurableRetryState {
  initializeReplicationSchema(db);
  const now = new Date().toISOString();
  const current = getRetryState(db);
  const nextCount = Number(current.retry_count || 0) + 1;
  db.prepare(`
    UPDATE replication_retry_state
    SET retry_count = ?, next_retry_at = ?, last_error = ?, last_attempt_at = ?,
        last_wake_result = COALESCE(?, last_wake_result),
        last_wake_at = CASE WHEN ? IS NOT NULL THEN ? ELSE last_wake_at END,
        updated_at = ?
    WHERE id = 1
  `).run(nextCount, nextRetryAtIso, errorMessage, now, wakeResult ?? null, wakeResult ?? null, now, now);
  return getRetryState(db);
}

export function resetRetryState(db: DatabaseSync, wakeResult?: string): void {
  initializeReplicationSchema(db);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE replication_retry_state
    SET retry_count = 0, next_retry_at = NULL, last_error = NULL, last_attempt_at = ?,
        last_wake_result = COALESCE(?, last_wake_result),
        last_wake_at = CASE WHEN ? IS NOT NULL THEN ? ELSE last_wake_at END,
        updated_at = ?
    WHERE id = 1
  `).run(now, wakeResult ?? null, wakeResult ?? null, now, now);
}

export function getMinAvailableOutboxSequence(db: DatabaseSync): number {
  initializeReplicationSchema(db);
  const row = db.prepare('SELECT MIN(sequence_number) AS min_seq FROM replication_outbox').get() as {
    min_seq: number | null;
  };
  return row?.min_seq ?? 0;
}

export function computeDatabaseStateChecksum(db: DatabaseSync): string {
  let state: any = { next_sequence: 1, applied_sequence: 0, leadership_epoch: 0, schema_version: 1 };
  try {
    state = db.prepare('SELECT * FROM replication_state WHERE id = 1').get() || state;
  } catch {
    // Table may not exist yet
  }
  const tables = ['users', 'platform_accounts', 'goals', 'user_settings', 'stat_snapshots', 'user_problems', 'leaderboard_scores'];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    try {
      const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number };
      counts[table] = Number(row?.c ?? 0);
    } catch {
      counts[table] = 0;
    }
  }
  const effectiveSeq = Math.max(Number(state.applied_sequence || 0), Number(state.next_sequence || 1) - 1);
  return createHash('sha256')
    .update(
      JSON.stringify({
        effectiveSequence: effectiveSeq,
        leadershipEpoch: Number(state.leadership_epoch || 0),
        schemaVersion: Number(state.schema_version || 1),
        counts
      })
    )
    .digest('hex');
}

export function getReplicationStatus(db: DatabaseSync): Record<string, unknown> {
  initializeReplicationSchema(db);
  const state = db.prepare('SELECT * FROM replication_state WHERE id = 1').get() as {
    next_sequence: number;
    applied_sequence: number;
    leadership_epoch: number;
    schema_version: number;
    updated_at: string;
  };
  const pending = db
    .prepare("SELECT COUNT(*) AS count FROM replication_outbox WHERE replication_status != 'acknowledged'")
    .get() as { count: number };
  const lastApplied = db
    .prepare('SELECT MAX(applied_at) AS last_applied_at FROM replication_applied')
    .get() as { last_applied_at: string | null };
  return {
    state,
    localSequence: Math.max(Number(state.applied_sequence || 0), Number(state.next_sequence || 1) - 1),
    appliedSequence: Number(state.applied_sequence || 0),
    nextSequence: Number(state.next_sequence || 1),
    leadershipEpoch: Number(state.leadership_epoch || 0),
    pendingTransactions: pending.count,
    lastCheckpointAt: lastApplied?.last_applied_at || state.updated_at || null,
    stateChecksum: computeDatabaseStateChecksum(db)
  };
}
