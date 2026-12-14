import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import express, { type Request, type Response } from 'express';
import { withReplicatedTransaction, type OutboxEvent, type ReplicationContext } from './replication.js';

export interface AuthorityLease {
  holderNodeId: string;
  leadershipEpoch: number;
  fencingToken: string;
  expiresAt: number;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAuthorityRequest(body: unknown, timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}:${JSON.stringify(body)}`).digest('hex');
}

function verifyAuthoritySignature(body: unknown, timestamp: string | undefined, sig: string | undefined, secret: string): boolean {
  if (!timestamp || !sig) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) return false;
  const expected = Buffer.from(signAuthorityRequest(body, timestamp, secret), 'hex');
  const actual = Buffer.from(sig, 'hex');
  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function createOwnershipAuthorityApp(dbPath: string, authoritySecret: string) {
  if (!authoritySecret) {
    throw new Error('OWNERSHIP_AUTHORITY_SECRET_REQUIRED');
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS authority_ownership (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      holder_node_id TEXT,
      leadership_epoch INTEGER NOT NULL DEFAULT 0,
      fencing_token_hash TEXT,
      lease_expires_at INTEGER,
      updated_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO authority_ownership (id, updated_at) VALUES (1, datetime('now'));

    CREATE TABLE IF NOT EXISTS authority_committed_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT NOT NULL UNIQUE,
      node_id TEXT NOT NULL,
      leadership_epoch INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      committed_at TEXT NOT NULL
    );
  `);

  const app = express();
  app.use(express.json({ limit: '64kb', strict: true }));

  app.get('/authority/status', (_req: Request, res: Response) => {
    const row = db
      .prepare('SELECT holder_node_id, leadership_epoch, lease_expires_at FROM authority_ownership WHERE id = 1')
      .get() as any;
    res.json({
      ok: true,
      holderNodeId: row?.holder_node_id || null,
      leadershipEpoch: Number(row?.leadership_epoch || 0),
      expiresAt: row?.lease_expires_at != null ? Number(row.lease_expires_at) : null
    });
  });

  app.use((req: Request, res: Response, next) => {
    const ts = req.header('X-CodePulse-Authority-Timestamp');
    const sig = req.header('X-CodePulse-Authority-Auth');
    if (!verifyAuthoritySignature(req.body ?? {}, ts, sig, authoritySecret)) {
      res.status(401).json({ ok: false, code: 'AUTHORITY_UNAUTHORIZED' });
      return;
    }
    next();
  });

  app.post('/authority/acquire', (req: Request, res: Response) => {
    const { nodeId, ttlMs = 30_000, fencingToken = randomUUID() } = req.body as {
      nodeId?: string;
      ttlMs?: number;
      fencingToken?: string;
    };
    if (!nodeId || !nodeId.trim() || ttlMs <= 0) {
      res.status(400).json({ ok: false, code: 'INVALID_OWNERSHIP_REQUEST' });
      return;
    }
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = db
        .prepare('SELECT holder_node_id, leadership_epoch, lease_expires_at FROM authority_ownership WHERE id = 1')
        .get() as any;
      if (
        current?.holder_node_id &&
        Number(current.lease_expires_at || 0) > now &&
        current.holder_node_id !== nodeId
      ) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, code: 'OWNERSHIP_HELD' });
        return;
      }
      const nextEpoch = Number(current?.leadership_epoch || 0) + 1;
      const expiresAt = now + ttlMs;
      db.prepare(`
        UPDATE authority_ownership
        SET holder_node_id = ?, leadership_epoch = ?, fencing_token_hash = ?, lease_expires_at = ?, updated_at = datetime('now')
        WHERE id = 1
      `).run(nodeId, nextEpoch, hashToken(fencingToken), expiresAt);
      db.exec('COMMIT');
      res.json({ ok: true, holderNodeId: nodeId, leadershipEpoch: nextEpoch, fencingToken, expiresAt });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ ok: false, code: 'AUTHORITY_INTERNAL_ERROR' });
    }
  });

  app.post('/authority/transfer', (req: Request, res: Response) => {
    const { fromNodeId, toNodeId, expectedEpoch, ttlMs = 30_000, fencingToken = randomUUID() } = req.body as {
      fromNodeId?: string;
      toNodeId?: string;
      expectedEpoch?: number;
      ttlMs?: number;
      fencingToken?: string;
    };
    if (!toNodeId || !toNodeId.trim() || expectedEpoch == null || ttlMs <= 0) {
      res.status(400).json({ ok: false, code: 'INVALID_OWNERSHIP_REQUEST' });
      return;
    }
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = db
        .prepare('SELECT holder_node_id, leadership_epoch FROM authority_ownership WHERE id = 1')
        .get() as any;
      if (Number(current?.leadership_epoch || 0) !== Number(expectedEpoch)) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, code: 'STALE_OWNERSHIP_EPOCH' });
        return;
      }
      if (current?.holder_node_id && fromNodeId && current.holder_node_id !== fromNodeId) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, code: 'OWNERSHIP_HELD' });
        return;
      }
      const nextEpoch = Number(current?.leadership_epoch || 0) + 1;
      const expiresAt = now + ttlMs;
      db.prepare(`
        UPDATE authority_ownership
        SET holder_node_id = ?, leadership_epoch = ?, fencing_token_hash = ?, lease_expires_at = ?, updated_at = datetime('now')
        WHERE id = 1
      `).run(toNodeId, nextEpoch, hashToken(fencingToken), expiresAt);
      db.exec('COMMIT');
      res.json({ ok: true, holderNodeId: toNodeId, leadershipEpoch: nextEpoch, fencingToken, expiresAt });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ ok: false, code: 'AUTHORITY_INTERNAL_ERROR' });
    }
  });

  app.post('/authority/validate', (req: Request, res: Response) => {
    const { nodeId, leadershipEpoch, fencingToken } = req.body as {
      nodeId?: string;
      leadershipEpoch?: number;
      fencingToken?: string;
    };
    if (!nodeId || !leadershipEpoch || !fencingToken) {
      res.status(409).json({ ok: false, valid: false, code: 'WRITE_AUTHORITY_UNAVAILABLE' });
      return;
    }
    const now = Date.now();
    const row = db
      .prepare('SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at FROM authority_ownership WHERE id = 1')
      .get() as any;
    const valid =
      Boolean(row) &&
      row.holder_node_id === nodeId &&
      Number(row.leadership_epoch) === Number(leadershipEpoch) &&
      row.fencing_token_hash === hashToken(fencingToken) &&
      Number(row.lease_expires_at || 0) > now;

    if (!valid) {
      res.status(409).json({
        ok: false,
        valid: false,
        code: 'FENCED_WRITE_REJECTED',
        currentEpoch: Number(row?.leadership_epoch || 0)
      });
      return;
    }
    res.json({ ok: true, valid: true, leadershipEpoch: Number(row.leadership_epoch) });
  });

  // Atomic commit-boundary fenced write inside a single ACID transaction
  app.post('/authority/commit', (req: Request, res: Response) => {
    const { nodeId, leadershipEpoch, fencingToken, idempotencyKey, entityType, entityId, payload } = req.body as {
      nodeId?: string;
      leadershipEpoch?: number;
      fencingToken?: string;
      idempotencyKey?: string;
      entityType?: string;
      entityId?: string;
      payload?: unknown;
    };
    if (!nodeId || !leadershipEpoch || !fencingToken || !idempotencyKey || !entityType || !entityId) {
      res.status(400).json({ ok: false, code: 'INVALID_COMMIT_REQUEST' });
      return;
    }
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db
        .prepare('SELECT id, leadership_epoch FROM authority_committed_log WHERE idempotency_key = ?')
        .get(idempotencyKey) as any;
      if (existing) {
        db.exec('COMMIT');
        res.json({ ok: true, status: 'duplicate', leadershipEpoch: Number(existing.leadership_epoch) });
        return;
      }

      const row = db
        .prepare('SELECT holder_node_id, leadership_epoch, fencing_token_hash, lease_expires_at FROM authority_ownership WHERE id = 1')
        .get() as any;
      const valid =
        Boolean(row) &&
        row.holder_node_id === nodeId &&
        Number(row.leadership_epoch) === Number(leadershipEpoch) &&
        row.fencing_token_hash === hashToken(fencingToken) &&
        Number(row.lease_expires_at || 0) > now;

      if (!valid) {
        db.exec('ROLLBACK');
        res.status(409).json({
          ok: false,
          code: 'FENCED_WRITE_REJECTED',
          currentEpoch: Number(row?.leadership_epoch || 0)
        });
        return;
      }

      db.prepare(`
        INSERT INTO authority_committed_log (idempotency_key, node_id, leadership_epoch, entity_type, entity_id, payload, committed_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(idempotencyKey, nodeId, leadershipEpoch, entityType, entityId, JSON.stringify(payload ?? {}));
      db.exec('COMMIT');
      res.json({ ok: true, status: 'committed', leadershipEpoch });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ ok: false, code: 'AUTHORITY_COMMIT_ERROR' });
    }
  });

  return {
    app,
    db,
    close: () => db.close()
  };
}

export function enforceAuthorityEpochFloor(db: DatabaseSync, minEpoch: number): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT leadership_epoch FROM authority_ownership WHERE id = 1').get() as any;
    const current = Number(row?.leadership_epoch || 0);
    if (current < minEpoch) {
      db.prepare("UPDATE authority_ownership SET leadership_epoch = ?, holder_node_id = NULL, fencing_token_hash = NULL, lease_expires_at = NULL, updated_at = datetime('now') WHERE id = 1").run(minEpoch);
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }
}

export async function validateExternalOwnershipAuthority(
  nodeId = process.env.REPLICATION_NODE_ID || process.env.NODE_ID,
  leadershipEpoch = Number(process.env.REPLICATION_LEADERSHIP_EPOCH || 0),
  fencingToken = process.env.REPLICATION_FENCING_TOKEN
): Promise<{ validated: boolean; epoch: number }> {
  const authorityUrl = process.env.OWNERSHIP_AUTHORITY_URL?.replace(/\/+$/, '');
  const authoritySecret = process.env.OWNERSHIP_AUTHORITY_SECRET || process.env.REPLICATION_PEER_SECRET;
  if (!authorityUrl) {
    return { validated: false, epoch: leadershipEpoch };
  }
  if (!authoritySecret || !nodeId || leadershipEpoch < 1 || !fencingToken) {
    throw new Error('WRITE_AUTHORITY_UNAVAILABLE');
  }

  const body = { nodeId, leadershipEpoch, fencingToken };
  const ts = String(Date.now());
  const timeoutMs = Math.max(500, Number(process.env.OWNERSHIP_AUTHORITY_TIMEOUT_MS || 2000));

  let res: globalThis.Response;
  try {
    res = await fetch(`${authorityUrl}/authority/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CodePulse-Authority-Timestamp': ts,
        'X-CodePulse-Authority-Auth': signAuthorityRequest(body, ts, authoritySecret)
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch {
    // Uncertain ownership (authority unreachable / partitioned / timed out) -> reject writes
    throw new Error('WRITE_AUTHORITY_UNCERTAIN');
  }

  if (res.status === 409) {
    throw new Error('FENCED_WRITE_REJECTED');
  }
  if (!res.ok) {
    throw new Error('WRITE_AUTHORITY_UNCERTAIN');
  }

  const data = (await res.json()) as { valid?: boolean; leadershipEpoch?: number };
  if (!data.valid) {
    throw new Error('FENCED_WRITE_REJECTED');
  }
  return { validated: true, epoch: Number(data.leadershipEpoch || leadershipEpoch) };
}

/**
 * Commit-boundary fenced write: validates against the independent Ownership Authority
 * immediately before committing inside BEGIN IMMEDIATE, and re-validates after
 * acquiring the SQLite write lock so epoch changes during active transactions
 * cannot commit stale writes.
 */
export async function withFencedWriteTransaction<T>(
  db: DatabaseSync,
  context: ReplicationContext,
  event: Omit<OutboxEvent, 'transactionId' | 'sequenceNumber' | 'sourceNodeId' | 'leadershipEpoch'>,
  work: () => T
): Promise<T> {
  await validateExternalOwnershipAuthority(context.nodeId, context.leadershipEpoch, context.fencingToken);
  const result = withReplicatedTransaction(db, context, event, work);
  return result;
}
