import type { D1Database } from '@cloudflare/workers-types';

export interface OwnershipLease {
  holderNodeId: string;
  epoch: number;
  fencingToken: string;
  expiresAt: number;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function initializeOwnershipAuthority(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS ownership_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      holder_node_id TEXT,
      leadership_epoch INTEGER NOT NULL DEFAULT 0,
      fencing_token_hash TEXT,
      lease_expires_at INTEGER,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`INSERT OR IGNORE INTO ownership_state (id, updated_at)
      VALUES (1, datetime('now'))`)
  ]);
}

export async function acquireD1Lease(
  db: D1Database,
  nodeId: string,
  now = Date.now(),
  ttlMs = 30_000
): Promise<OwnershipLease> {
  await initializeOwnershipAuthority(db);
  const fencingToken = crypto.randomUUID();
  const tokenHash = await hashToken(fencingToken);
  const result = await db.prepare(`
    UPDATE ownership_state
    SET holder_node_id = ?, leadership_epoch = leadership_epoch + 1,
        fencing_token_hash = ?, lease_expires_at = ?, updated_at = datetime('now')
    WHERE id = 1 AND (lease_expires_at IS NULL OR lease_expires_at <= ? OR holder_node_id = ?)
  `).bind(nodeId, tokenHash, now + ttlMs, now, nodeId).run();
  if (!result.meta.changes) throw new Error('OWNERSHIP_HELD');
  const row = await db.prepare('SELECT holder_node_id, leadership_epoch, lease_expires_at FROM ownership_state WHERE id = 1').first<any>();
  return { holderNodeId: row.holder_node_id, epoch: row.leadership_epoch, fencingToken, expiresAt: row.lease_expires_at };
}

export async function assertD1Lease(
  db: D1Database,
  lease: OwnershipLease,
  nodeId: string,
  now = Date.now()
): Promise<void> {
  const tokenHash = await hashToken(lease.fencingToken);
  const row = await db.prepare(`
    SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at
    FROM ownership_state WHERE id = 1
  `).first<any>();
  if (!row || row.holder_node_id !== nodeId || row.leadership_epoch !== lease.epoch ||
      row.fencing_token_hash !== tokenHash || Number(row.lease_expires_at) <= now) {
    throw new Error('FENCED_WRITE_REJECTED');
  }
}

export async function renewD1Lease(
  db: D1Database,
  lease: OwnershipLease,
  now = Date.now(),
  ttlMs = 30_000
): Promise<OwnershipLease> {
  await assertD1Lease(db, lease, lease.holderNodeId, now);
  const tokenHash = await hashToken(lease.fencingToken);
  const result = await db.prepare(`
    UPDATE ownership_state
    SET lease_expires_at = ?, updated_at = datetime('now')
    WHERE id = 1 AND holder_node_id = ? AND leadership_epoch = ?
      AND fencing_token_hash = ? AND lease_expires_at > ?
  `).bind(now + ttlMs, lease.holderNodeId, lease.epoch, tokenHash, now).run();
  if (!result.meta.changes) throw new Error('FENCED_WRITE_REJECTED');
  return { ...lease, expiresAt: now + ttlMs };
}
