import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { OwnershipLease } from './types.js';

export interface DurableOwnershipAuthority {
  acquire(nodeId: string, now?: number, ttlMs?: number): OwnershipLease;
  renew(lease: OwnershipLease, now?: number, ttlMs?: number): OwnershipLease;
  assertWrite(lease: OwnershipLease, now?: number): void;
  current(): OwnershipLease | null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class SQLiteOwnershipAuthority implements DurableOwnershipAuthority {
  constructor(private readonly db: DatabaseSync) {
    this.db.exec(`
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

  acquire(nodeId: string, now = Date.now(), ttlMs = 30_000): OwnershipLease {
    const token = randomUUID();
    const result = this.db.prepare(`
      UPDATE ownership_state
      SET holder_node_id = ?, leadership_epoch = leadership_epoch + 1,
          fencing_token_hash = ?, lease_expires_at = ?, updated_at = datetime('now')
      WHERE id = 1 AND (lease_expires_at IS NULL OR lease_expires_at <= ? OR holder_node_id = ?)
    `).run(nodeId, hashToken(token), now + ttlMs, now, nodeId);
    if (!result.changes) throw new Error('OWNERSHIP_HELD');
    const row = this.db.prepare('SELECT holder_node_id, leadership_epoch, lease_expires_at FROM ownership_state WHERE id = 1').get() as any;
    return { holderNodeId: row.holder_node_id, epoch: row.leadership_epoch, fencingToken: token, expiresAt: row.lease_expires_at };
  }

  renew(lease: OwnershipLease, now = Date.now(), ttlMs = 30_000): OwnershipLease {
    this.assertWrite(lease, now);
    const result = this.db.prepare(`
      UPDATE ownership_state SET lease_expires_at = ?, updated_at = datetime('now')
      WHERE id = 1 AND holder_node_id = ? AND leadership_epoch = ? AND fencing_token_hash = ? AND lease_expires_at > ?
    `).run(now + ttlMs, lease.holderNodeId, lease.epoch, hashToken(lease.fencingToken), now);
    if (!result.changes) throw new Error('FENCED_WRITE_REJECTED');
    return { ...lease, expiresAt: now + ttlMs };
  }

  assertWrite(lease: OwnershipLease, now = Date.now()): void {
    const row = this.db.prepare(`
      SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at
      FROM ownership_state WHERE id = 1
    `).get() as any;
    if (!row || row.holder_node_id !== lease.holderNodeId || row.leadership_epoch !== lease.epoch ||
        row.fencing_token_hash !== hashToken(lease.fencingToken) || Number(row.lease_expires_at) <= now) {
      throw new Error('FENCED_WRITE_REJECTED');
    }
  }

  current(): OwnershipLease | null {
    // The plaintext fencing token is intentionally never persisted. Callers must
    // retain the lease returned by acquire/renew; an authority read cannot mint
    // or reconstruct a valid token.
    return null;
  }
}
