import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { postgresAdapter } from './adapter/postgres.adapter.js';
import { getDb } from './database.js';
import {
  computeReplicationChecksum,
  getReplicationContext,
  withReplicatedTransaction,
  type OutboxEvent,
  type ReplicationContext
} from './replication.js';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface PostgresOwnershipLease {
  holderNodeId: string;
  leadershipEpoch: number;
  fencingToken: string;
  expiresAt: string;
}

export async function acquirePostgresOwnership(
  pool: Pool,
  nodeId: string,
  ttlMs = 30_000,
  fencingToken = randomUUID()
): Promise<PostgresOwnershipLease> {
  if (!nodeId.trim() || ttlMs <= 0) throw new Error('INVALID_OWNERSHIP_REQUEST');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT holder_node_id, leadership_epoch, lease_expires_at
       FROM ownership_state WHERE id = 1 FOR UPDATE`
    );
    const current = res.rows[0];
    if (
      current?.holder_node_id &&
      current.lease_expires_at &&
      new Date(current.lease_expires_at).getTime() > Date.now() &&
      current.holder_node_id !== nodeId
    ) {
      throw new Error('OWNERSHIP_HELD');
    }
    const nextEpoch = Number(current?.leadership_epoch || 0) + 1;
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();
    await client.query(
      `UPDATE ownership_state
       SET holder_node_id = $1,
           leadership_epoch = $2,
           fencing_token_hash = $3,
           ownership_status = 'active',
           acquired_at = NOW(),
           lease_expires_at = $4,
           updated_at = NOW()
       WHERE id = 1`,
      [nodeId, nextEpoch, hashToken(fencingToken), expiresAt]
    );
    await client.query('COMMIT');
    return { holderNodeId: nodeId, leadershipEpoch: nextEpoch, fencingToken, expiresAt };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

export async function transferPostgresOwnership(
  pool: Pool,
  fromNodeId: string,
  toNodeId: string,
  expectedEpoch: number,
  ttlMs = 30_000,
  fencingToken = randomUUID()
): Promise<PostgresOwnershipLease> {
  if (!toNodeId.trim() || ttlMs <= 0) throw new Error('INVALID_OWNERSHIP_REQUEST');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT holder_node_id, leadership_epoch FROM ownership_state WHERE id = 1 FOR UPDATE`
    );
    const current = res.rows[0];
    if (Number(current?.leadership_epoch || 0) !== expectedEpoch) {
      throw new Error('STALE_OWNERSHIP_EPOCH');
    }
    if (current?.holder_node_id && fromNodeId && current.holder_node_id !== fromNodeId) {
      throw new Error('OWNERSHIP_HELD');
    }
    const nextEpoch = Number(current?.leadership_epoch || 0) + 1;
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();
    await client.query(
      `UPDATE ownership_state
       SET holder_node_id = $1,
           leadership_epoch = $2,
           fencing_token_hash = $3,
           ownership_status = 'active',
           last_transfer_at = NOW(),
           lease_expires_at = $4,
           updated_at = NOW()
       WHERE id = 1`,
      [toNodeId, nextEpoch, hashToken(fencingToken), expiresAt]
    );
    await client.query('COMMIT');
    return { holderNodeId: toNodeId, leadershipEpoch: nextEpoch, fencingToken, expiresAt };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

export async function renewPostgresOwnership(
  pool: Pool,
  nodeId: string,
  leadershipEpoch: number,
  fencingToken: string,
  ttlMs = 60_000
): Promise<PostgresOwnershipLease> {
  if (!nodeId.trim() || leadershipEpoch < 1 || !fencingToken || ttlMs <= 0) {
    throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at
       FROM ownership_state WHERE id = 1 FOR UPDATE`
    );
    const lease = res.rows[0];
    if (
      !lease ||
      lease.holder_node_id !== nodeId ||
      Number(lease.leadership_epoch) !== leadershipEpoch ||
      lease.fencing_token_hash !== hashToken(fencingToken) ||
      !lease.lease_expires_at ||
      new Date(lease.lease_expires_at).getTime() <= Date.now()
    ) {
      throw new Error('FENCED_WRITE_REJECTED');
    }

    const expiresAt = new Date(Date.now() + ttlMs).toISOString();
    await client.query(
      `UPDATE ownership_state
       SET lease_expires_at = $1, updated_at = NOW()
       WHERE id = 1`,
      [expiresAt]
    );
    await client.query('COMMIT');
    return { holderNodeId: nodeId, leadershipEpoch, fencingToken, expiresAt };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Mandatory PostgreSQL Transaction Pattern:
 * 1. BEGIN
 * 2. SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE
 * 3. Verify owner, epoch, fencing token, and lease expiry
 * 4. Execute application mutation
 * 5. Insert transactional outbox event in the same transaction
 * 6. COMMIT while FOR UPDATE lock is held
 */
export async function withPostgresFencedTransaction<T>(
  pool: Pool,
  context: ReplicationContext,
  event: Omit<OutboxEvent, 'transactionId' | 'sequenceNumber' | 'sourceNodeId' | 'leadershipEpoch'>,
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!context.nodeId || context.leadershipEpoch < 1 || !context.fencingToken) {
    throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
  }
  const client = await pool.connect();
  const transactionId = randomUUID();
  const now = new Date().toISOString();
  try {
    await client.query('BEGIN');

    const ownRes = await client.query(
      `SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at
       FROM ownership_state WHERE id = 1 FOR UPDATE`
    );
    const lease = ownRes.rows[0];
    if (
      !lease ||
      lease.holder_node_id !== context.nodeId ||
      Number(lease.leadership_epoch) !== context.leadershipEpoch ||
      lease.fencing_token_hash !== hashToken(context.fencingToken) ||
      !lease.lease_expires_at ||
      new Date(lease.lease_expires_at).getTime() <= Date.now()
    ) {
      throw new Error('FENCED_WRITE_REJECTED');
    }

    const seqRes = await client.query(
      `SELECT next_sequence FROM replication_state WHERE id = 1 FOR UPDATE`
    );
    const sequenceNumber = Number(seqRes.rows[0]?.next_sequence || 1);
    const schemaVersion = context.schemaVersion ?? event.schemaVersion ?? 1;
    const payloadChecksum = computeReplicationChecksum({
      transactionId,
      sourceNodeId: context.nodeId,
      leadershipEpoch: context.leadershipEpoch,
      sequenceNumber,
      operationType: event.operationType,
      entityType: event.entityType,
      entityId: event.entityId,
      payload: event.payload,
      schemaVersion,
      committedAt: now
    });

    const result = await work(client);

    await client.query(
      `INSERT INTO replication_outbox (
         transaction_id, source_node_id, leadership_epoch, sequence_number,
         operation_type, entity_type, entity_id, payload, payload_checksum,
         schema_version, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)`,
      [
        transactionId,
        context.nodeId,
        context.leadershipEpoch,
        sequenceNumber,
        event.operationType,
        event.entityType,
        event.entityId,
        JSON.stringify(event.payload ?? {}),
        payloadChecksum,
        schemaVersion,
        now
      ]
    );

    await client.query(
      `UPDATE replication_state
       SET next_sequence = $1, leadership_epoch = $2, updated_at = NOW()
       WHERE id = 1`,
      [sequenceNumber + 1, context.leadershipEpoch]
    );

    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Unified authoritative transaction dispatcher:
 * - When DATABASE_URL is configured (or DB_DIALECT === 'postgres'), strictly uses
 *   PostgreSQL FOR UPDATE ownership fencing and never falls back to SQLite.
 * - Otherwise (local SQLite test fixtures only), uses withReplicatedTransaction.
 */
export async function withAuthoritativeTransaction<T = void>(
  event: Omit<OutboxEvent, 'transactionId' | 'sequenceNumber' | 'sourceNodeId' | 'leadershipEpoch'>,
  pgWork: (client: PoolClient) => Promise<T>,
  sqliteWork: () => T | unknown
): Promise<T> {
  const ctx = getReplicationContext();
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  if (!isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')) {
    if (!primaryWriteEnabled) {
      throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
    }
    return withPostgresFencedTransaction(postgresAdapter.getPool(), ctx, event, pgWork);
  }
  return withReplicatedTransaction(getDb(), ctx, event, sqliteWork) as T;
}

let primaryWriteEnabled = true;

export function isPrimaryWriteEnabled(): boolean {
  return primaryWriteEnabled;
}

export function setPrimaryWriteEnabled(enabled: boolean): void {
  primaryWriteEnabled = enabled;
}

export interface OwnershipRenewalWorkerOptions {
  pool: Pool;
  nodeId: string;
  epoch: number;
  fencingToken: string;
  ttlMs?: number;
  intervalMs?: number;
  jitterMs?: number;
  onFailure?: (err: Error) => void;
}

export function startOwnershipRenewalWorker(opts: OwnershipRenewalWorkerOptions): { stop: () => void } {
  const ttlMs = opts.ttlMs ?? 60_000;
  const intervalMs = opts.intervalMs ?? 20_000;
  const jitterMs = opts.jitterMs ?? 2_000;
  let stopped = false;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleNext = () => {
    if (stopped) return;
    const jitter = jitterMs > 0 ? Math.floor((Math.random() * 2 - 1) * jitterMs) : 0;
    const delay = Math.max(10, intervalMs + jitter);
    timer = setTimeout(tick, delay);
    timer.unref();
  };

  const tick = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      await renewPostgresOwnership(opts.pool, opts.nodeId, opts.epoch, opts.fencingToken, ttlMs);
      primaryWriteEnabled = true;
    } catch (err: any) {
      primaryWriteEnabled = false;
      const error = err instanceof Error ? err : new Error(String(err));
      console.error('[OwnershipRenewal] Lease renewal failed; protected writes disabled:', error.message);
      opts.onFailure?.(error);
    } finally {
      inFlight = false;
      scheduleNext();
    }
  };

  scheduleNext();
  return {
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }
  };
}
