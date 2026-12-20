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
export function isActiveActiveMode(): boolean {
  return (
    process.env.DEPLOYMENT_MODE === 'active-active' ||
    (process.env.NODE_ROLE || '').toLowerCase() === 'active'
  );
}

export async function withPostgresFencedTransaction<T>(
  pool: Pool,
  context: ReplicationContext,
  event: Omit<OutboxEvent, 'transactionId' | 'sequenceNumber' | 'sourceNodeId' | 'leadershipEpoch'>,
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (isActiveActiveMode()) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    } finally {
      client.release();
    }
  }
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
  if (isActiveActiveMode()) {
    if (process.env.NODE_ROLE === 'standby') {
      throw new Error('STANDBY_READ_ONLY');
    }
    return withPostgresFencedTransaction(postgresAdapter.getPool(), ctx, event, pgWork);
  }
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
  idleSuspendMs?: number;
  onFailure?: (err: Error) => void;
}

let lastActivityAt = Date.now();
let activeOperationCount = 0;

export function recordApplicationActivity(): void {
  lastActivityAt = Date.now();
}

export function getLastActivityAt(): number {
  return lastActivityAt;
}

export async function withActiveOperation<T>(fn: () => Promise<T>): Promise<T> {
  activeOperationCount += 1;
  recordApplicationActivity();
  try {
    return await fn();
  } finally {
    activeOperationCount = Math.max(0, activeOperationCount - 1);
    recordApplicationActivity();
  }
}

export function startOwnershipRenewalWorker(opts: OwnershipRenewalWorkerOptions): { stop: () => void; isIdlePaused: () => boolean } {
  const ttlMs = opts.ttlMs ?? 60_000;
  const intervalMs = opts.intervalMs ?? 20_000;
  const jitterMs = opts.jitterMs ?? 2_000;
  const idleSuspendMs = opts.idleSuspendMs ?? Number(process.env.OWNERSHIP_IDLE_SUSPEND_MS || 0);
  let stopped = false;
  let inFlight = false;
  let idlePaused = false;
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
    if (idleSuspendMs > 0 && activeOperationCount === 0 && Date.now() - lastActivityAt >= idleSuspendMs) {
      idlePaused = true;
      scheduleNext();
      return;
    }
    idlePaused = false;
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
    isIdlePaused: () => idlePaused,
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }
  };
}

export function isPostgresEnabled(): boolean {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  return !isSqliteTestFixture && Boolean(process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres');
}

/**
 * Convenience wrapper for application mutations to execute inside a
 * database-fenced PostgreSQL transaction.
 */
export async function withFencedPostgresWrite<T>(
  entityType: string,
  entityId: string,
  operationType: 'insert' | 'update' | 'delete' | 'custom',
  payload: Record<string, unknown>,
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (process.env.NODE_ROLE === 'standby') {
    throw new Error('STANDBY_READ_ONLY');
  }
  const ctx = getReplicationContext();
  return withPostgresFencedTransaction(
    postgresAdapter.getPool(),
    ctx,
    { operationType, entityType, entityId, payload, schemaVersion: 1 },
    work
  );
}

const MUTATING_SQL_REGEX = /^\s*(?:INSERT|UPDATE|DELETE|MERGE|ALTER|CREATE|DROP|TRUNCATE)\b|^\s*WITH\b[\s\S]*\b(?:INSERT|UPDATE|DELETE)\b/i;

function extractSqlText(queryTextOrConfig: unknown): string {
  if (typeof queryTextOrConfig === 'string') return queryTextOrConfig;
  if (queryTextOrConfig && typeof queryTextOrConfig === 'object' && 'text' in queryTextOrConfig) {
    return String((queryTextOrConfig as { text: unknown }).text || '');
  }
  return '';
}

async function assertOwnershipInTransaction(client: PoolClient, context: ReplicationContext): Promise<void> {
  if (!context.nodeId || context.leadershipEpoch < 1 || !context.fencingToken) {
    throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
  }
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
}

function isAuthFencingRequired(): boolean {
  if (isActiveActiveMode()) return false;
  return (
    Boolean(process.env.REPLICATION_FENCING_TOKEN) ||
    process.env.WRITE_AUTHORITY_REQUIRED === 'true' ||
    process.env.NODE_ENV === 'production'
  );
}

/**
 * Wraps a pg.Pool for Better Auth so that every mutating query on auth tables
 * executes inside a PostgreSQL FOR UPDATE ownership-fenced transaction.
 */
export function createFencedAuthPool(pool: Pool): Pool {
  const originalQuery = pool.query.bind(pool) as (...args: any[]) => Promise<any>;
  const originalConnect = pool.connect.bind(pool) as () => Promise<PoolClient>;

  const fencedQuery = async (...args: any[]): Promise<any> => {
    const sql = extractSqlText(args[0]);
    if (!MUTATING_SQL_REGEX.test(sql)) {
      return originalQuery(...args);
    }
    if (process.env.NODE_ROLE === 'standby') {
      throw new Error('STANDBY_READ_ONLY');
    }
    if (!isAuthFencingRequired()) {
      return originalQuery(...args);
    }
    if (!primaryWriteEnabled) {
      throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
    }

    const ctx = getReplicationContext();
    const client = await originalConnect();
    try {
      await client.query('BEGIN');
      await assertOwnershipInTransaction(client, ctx);
      const result = await (client.query as (...a: any[]) => Promise<any>)(...args);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    } finally {
      client.release();
    }
  };

  const fencedConnect = async (): Promise<PoolClient> => {
    const client = await originalConnect();
    const origClientQuery = client.query.bind(client) as (...args: any[]) => Promise<any>;
    const origRelease = client.release.bind(client);
    let inTransaction = false;
    let fencedInTransaction = false;

    const wrappedClient = Object.create(client) as PoolClient;
    wrappedClient.query = (async (...args: any[]): Promise<any> => {
      const sql = extractSqlText(args[0]).trim();
      if (/^BEGIN\b/i.test(sql)) {
        inTransaction = true;
        fencedInTransaction = false;
        return origClientQuery(...args);
      }
      if (/^(?:COMMIT|ROLLBACK)\b/i.test(sql)) {
        inTransaction = false;
        fencedInTransaction = false;
        return origClientQuery(...args);
      }
      if (!MUTATING_SQL_REGEX.test(sql)) {
        return origClientQuery(...args);
      }
      if (process.env.NODE_ROLE === 'standby') {
        throw new Error('STANDBY_READ_ONLY');
      }
      if (!isAuthFencingRequired()) {
        return origClientQuery(...args);
      }
      if (!primaryWriteEnabled) {
        throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
      }

      const ctx = getReplicationContext();
      if (inTransaction) {
        if (!fencedInTransaction) {
          await assertOwnershipInTransaction(wrappedClient, ctx);
          fencedInTransaction = true;
        }
        return origClientQuery(...args);
      }

      await origClientQuery('BEGIN');
      try {
        await assertOwnershipInTransaction(wrappedClient, ctx);
        const res = await origClientQuery(...args);
        await origClientQuery('COMMIT');
        return res;
      } catch (err) {
        try { await origClientQuery('ROLLBACK'); } catch { /* ignore */ }
        throw err;
      }
    }) as any;

    wrappedClient.release = ((err?: Error | boolean) => {
      inTransaction = false;
      fencedInTransaction = false;
      return origRelease(err);
    }) as any;

    return wrappedClient;
  };

  const proxyPool = Object.create(pool) as Pool;
  proxyPool.query = fencedQuery as any;
  proxyPool.connect = fencedConnect as any;
  return proxyPool;
}
