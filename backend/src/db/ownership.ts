import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './database.js';
import { hasIncompleteRecoveryMarker } from './snapshot.js';

export interface OwnershipLeaseRecord {
  holderNodeId: string;
  leadershipEpoch: number;
  fencingTokenHash: string;
  expiresAt: number;
}

export interface AcquiredOwnershipLease extends OwnershipLeaseRecord {
  fencingToken: string;
}

export function initializeOwnershipSchema(db: DatabaseSync = getDb()): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ownership_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      holder_node_id TEXT,
      leadership_epoch INTEGER NOT NULL DEFAULT 0,
      fencing_token_hash TEXT,
      lease_expires_at INTEGER,
      updated_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO ownership_state (id, updated_at) VALUES (1, datetime('now'));
  `);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function acquireOwnershipLease(
  db: DatabaseSync = getDb(),
  nodeId: string,
  now = Date.now(),
  ttlMs = 30_000,
  fencingToken = randomUUID()
): AcquiredOwnershipLease {
  if (!nodeId.trim() || ttlMs <= 0) throw new Error('INVALID_OWNERSHIP_REQUEST');
  initializeOwnershipSchema(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = readOwnership(db);
    if (current && current.expiresAt > now && current.holderNodeId !== nodeId) {
      throw new Error('OWNERSHIP_HELD');
    }
    const nextEpoch = (current?.leadershipEpoch || 0) + 1;
    const tokenHash = hashToken(fencingToken);
    db.prepare(`
      UPDATE ownership_state
      SET holder_node_id = ?, leadership_epoch = ?, fencing_token_hash = ?,
          lease_expires_at = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(nodeId, nextEpoch, tokenHash, now + ttlMs);
    db.exec('COMMIT');
    return { holderNodeId: nodeId, leadershipEpoch: nextEpoch, fencingTokenHash: tokenHash, expiresAt: now + ttlMs, fencingToken };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  }
}

export function readOwnership(db: DatabaseSync = getDb()): OwnershipLeaseRecord | null {
  initializeOwnershipSchema(db);
  const row = db.prepare(`
    SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at
    FROM ownership_state WHERE id = 1
  `).get() as any;
  if (!row?.holder_node_id || !row?.fencing_token_hash || row.lease_expires_at == null) return null;
  return {
    holderNodeId: String(row.holder_node_id),
    leadershipEpoch: Number(row.leadership_epoch),
    fencingTokenHash: String(row.fencing_token_hash),
    expiresAt: Number(row.lease_expires_at)
  };
}

export function assertWriteAuthority(
  db: DatabaseSync = getDb(),
  now = Date.now(),
  expectedNodeId = process.env.REPLICATION_NODE_ID || process.env.NODE_ID,
  expectedEpoch = Number(process.env.REPLICATION_LEADERSHIP_EPOCH || 0),
  fencingToken = process.env.REPLICATION_FENCING_TOKEN
): void {
  if (!expectedNodeId || expectedEpoch < 1 || !fencingToken) {
    throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
  }
  const lease = readOwnership(db);
  if (!lease || lease.holderNodeId !== expectedNodeId || lease.leadershipEpoch !== expectedEpoch ||
      lease.fencingTokenHash !== hashToken(fencingToken) || lease.expiresAt <= now) {
    throw new Error('FENCED_WRITE_REJECTED');
  }
}

export function requireWriteAuthorityIfConfigured(db: DatabaseSync = getDb()): void {
  if (process.env.WRITE_AUTHORITY_REQUIRED === 'true' || process.env.NODE_ENV === 'production') {
    assertWriteAuthority(db);
  }
}

export function transferOwnership(
  db: DatabaseSync = getDb(),
  fromNodeId: string,
  toNodeId: string,
  expectedEpoch: number,
  now = Date.now(),
  ttlMs = 30_000,
  fencingToken = randomUUID()
): AcquiredOwnershipLease {
  if (!toNodeId.trim() || ttlMs <= 0) throw new Error('INVALID_OWNERSHIP_REQUEST');
  initializeOwnershipSchema(db);
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = readOwnership(db);
    if (current && current.holderNodeId !== fromNodeId && current.expiresAt > now) {
      throw new Error('OWNERSHIP_HELD');
    }
    if (current && current.leadershipEpoch !== expectedEpoch) {
      throw new Error('STALE_OWNERSHIP_EPOCH');
    }
    const nextEpoch = (current?.leadershipEpoch || 0) + 1;
    const tokenHash = hashToken(fencingToken);
    db.prepare(`
      UPDATE ownership_state
      SET holder_node_id = ?, leadership_epoch = ?, fencing_token_hash = ?,
          lease_expires_at = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(toNodeId, nextEpoch, tokenHash, now + ttlMs);
    db.exec('COMMIT');
    return {
      holderNodeId: toNodeId,
      leadershipEpoch: nextEpoch,
      fencingTokenHash: tokenHash,
      expiresAt: now + ttlMs,
      fencingToken
    };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  }
}

export function isPromotionEligible(dbPath: string, recoveryIncomplete = false): { eligible: boolean; reason: string } {
  if (recoveryIncomplete || hasIncompleteRecoveryMarker(dbPath)) {
    return { eligible: false, reason: 'INCOMPLETE_RECOVERY' };
  }
  if (process.env.ALLOW_AUTOMATIC_FAILOVER !== 'true') {
    return { eligible: false, reason: 'AUTOMATIC_FAILOVER_DISABLED' };
  }
  return { eligible: true, reason: 'OK' };
}
