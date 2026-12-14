import { createHmac, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/database.js';
import {
  computeDatabaseStateChecksum,
  getMinAvailableOutboxSequence,
  getOutboxEventsAfter,
  initializeReplicationSchema
} from '../db/replication.js';
import {
  AuthenticatedReplicationReceiver,
  signReplicationEvent,
  type ReplicationEnvelope,
  type ReplicationHandler
} from '../db/replication-receiver.js';
import { createSqliteSnapshot } from '../db/snapshot.js';
import { standbyLifecycle } from './standby-lifecycle.js';

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function requestMac(body: unknown, secret: string): string {
  return createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');
}

export function signPeerGetRequest(method: string, fullPath: string, timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`${method.toUpperCase()}:${fullPath}:${timestamp}`).digest('hex');
}

function validHexHmac(expectedHex: string, receivedHex: string | undefined): boolean {
  if (!receivedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const received = Buffer.from(receivedHex, 'hex');
  return expected.length > 0 && expected.length === received.length && timingSafeEqual(expected, received);
}

function validateReplayTimestamp(timestampHeader: string | undefined): boolean {
  if (!timestampHeader) return true; // Backward-compatible if caller omits timestamp on POST
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) return false;
  return Math.abs(Date.now() - ts) <= MAX_CLOCK_SKEW_MS;
}

export function createReplicationTransport(handlers: ReadonlyMap<string, ReplicationHandler>) {
  const router = express.Router();
  router.use(express.json({ limit: '1mb', strict: true }));

  const replicationLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Replication rate limit exceeded.' }
  });
  router.use(replicationLimiter);

  // Shared peer authentication middleware
  router.use((req: Request, res: Response, next: NextFunction) => {
    const secret = process.env.REPLICATION_PEER_SECRET;
    const expectedSource = process.env.REPLICATION_PEER_NODE_ID;
    if (!secret || !expectedSource) {
      res.status(503).json({ success: false, error: 'Replication transport is not configured.' });
      return;
    }

    const tsHeader = req.header('X-CodePulse-Replication-Timestamp');
    if (!validateReplayTimestamp(tsHeader)) {
      res.status(401).json({ success: false, error: 'Replication request timestamp outside replay window.' });
      return;
    }

    const authHeader = req.header('X-CodePulse-Replication-Auth');
    const isValid =
      req.method === 'POST'
        ? validHexHmac(requestMac(req.body, secret), authHeader)
        : Boolean(tsHeader) && validHexHmac(signPeerGetRequest(req.method, req.originalUrl, tsHeader!, secret), authHeader);

    if (!isValid) {
      res.status(401).json({ success: false, error: 'Unauthorized replication request.' });
      return;
    }

    const peerIdHeader = req.header('X-CodePulse-Node-Id');
    if (peerIdHeader && peerIdHeader !== expectedSource) {
      res.status(401).json({ success: false, error: 'Unexpected peer node identity.' });
      return;
    }

    next();
  });

  // 1. Receive single replicated event
  router.post('/events', (req: Request, res: Response) => {
    const secret = process.env.REPLICATION_PEER_SECRET!;
    const expectedSource = process.env.REPLICATION_PEER_NODE_ID!;
    standbyLifecycle.beginReplicationTransaction(1);
    let ackSent = false;
    try {
      const receiver = new AuthenticatedReplicationReceiver(getDb(), expectedSource, secret, handlers);
      const result = receiver.receive(req.body as ReplicationEnvelope);
      const state = getDb()
        .prepare('SELECT applied_sequence FROM replication_state WHERE id = 1')
        .get() as { applied_sequence: number };
      const ackPayload = {
        success: true,
        result,
        appliedSequence: Number(state?.applied_sequence || 0),
        acknowledgedAt: new Date().toISOString()
      };
      const ackSignature = requestMac(ackPayload, secret);
      ackSent = true;
      res.status(200).json({ ...ackPayload, ackSignature });
    } catch (error: any) {
      const code = String(error?.message || 'REPLICATION_REJECTED');
      const status =
        code === 'REPLICATION_SEQUENCE_GAP' || code === 'REPLICATION_STALE_EPOCH'
          ? 409
          : code.includes('AUTHENTICATION')
            ? 401
            : 422;
      res.status(status).json({ success: false, error: 'Replication event rejected.', code });
    } finally {
      standbyLifecycle.endReplicationTransaction(ackSent);
    }
  });

  // 1b. Receive bounded batch of replicated events with signed acknowledgement
  router.post('/events/batch', (req: Request, res: Response) => {
    const secret = process.env.REPLICATION_PEER_SECRET!;
    const expectedSource = process.env.REPLICATION_PEER_NODE_ID!;
    const events = Array.isArray((req.body as any)?.events) ? ((req.body as any).events as ReplicationEnvelope[]) : null;
    if (!events || events.length === 0 || events.length > 500) {
      res.status(422).json({ success: false, error: 'Invalid replication batch.', code: 'REPLICATION_BATCH_INVALID' });
      return;
    }
    standbyLifecycle.beginReplicationTransaction(events.length);
    let ackSent = false;
    try {
      const receiver = new AuthenticatedReplicationReceiver(getDb(), expectedSource, secret, handlers);
      let appliedCount = 0;
      let duplicateCount = 0;
      const acknowledgedTransactionIds: string[] = [];
      for (const envelope of events) {
        const result = receiver.receive(envelope);
        if (result === 'applied') appliedCount += 1;
        else duplicateCount += 1;
        acknowledgedTransactionIds.push(envelope.transactionId);
      }
      const state = getDb()
        .prepare('SELECT applied_sequence FROM replication_state WHERE id = 1')
        .get() as { applied_sequence: number };
      const ackPayload = {
        success: true,
        appliedCount,
        duplicateCount,
        acknowledgedTransactionIds,
        appliedSequence: Number(state?.applied_sequence || 0),
        acknowledgedAt: new Date().toISOString()
      };
      const ackSignature = requestMac(ackPayload, secret);
      ackSent = true;
      res.status(200).json({ ...ackPayload, ackSignature });
    } catch (error: any) {
      const code = String(error?.message || 'REPLICATION_REJECTED');
      const status =
        code === 'REPLICATION_SEQUENCE_GAP' || code === 'REPLICATION_STALE_EPOCH'
          ? 409
          : code.includes('AUTHENTICATION')
            ? 401
            : 422;
      res.status(status).json({ success: false, error: 'Replication batch rejected.', code });
    } finally {
      standbyLifecycle.endReplicationTransaction(ackSent);
    }
  });

  // 2. Exchange replication checkpoint & state checksum
  router.get('/checkpoint', (_req: Request, res: Response) => {
    const db = getDb();
    initializeReplicationSchema(db);
    const state = db
      .prepare('SELECT next_sequence, applied_sequence, leadership_epoch, schema_version, updated_at FROM replication_state WHERE id = 1')
      .get() as {
      next_sequence: number;
      applied_sequence: number;
      leadership_epoch: number;
      schema_version: number;
      updated_at: string;
    };
    const minOutboxSequence = getMinAvailableOutboxSequence(db);
    res.json({
      success: true,
      nodeId: process.env.REPLICATION_NODE_ID || process.env.HOSTNAME || 'local-node',
      role: process.env.NODE_ROLE || 'primary',
      leadershipEpoch: Number(state.leadership_epoch || 0),
      nextSequence: Number(state.next_sequence || 1),
      appliedSequence: Number(state.applied_sequence || 0),
      effectiveSequence: Math.max(Number(state.applied_sequence || 0), Number(state.next_sequence || 1) - 1),
      minOutboxSequence,
      schemaVersion: Number(state.schema_version || 1),
      stateChecksum: computeDatabaseStateChecksum(db),
      timestamp: new Date().toISOString()
    });
  });

  // 3. Fetch missing outbox events for incremental catch-up
  router.get('/events', (req: Request, res: Response) => {
    const secret = process.env.REPLICATION_PEER_SECRET!;
    const db = getDb();
    const afterSequence = Math.max(0, Number(req.query.afterSequence ?? 0));
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100)));
    const rows = getOutboxEventsAfter(db, afterSequence, limit);
    const envelopes: ReplicationEnvelope[] = rows.map((row) => {
      const base: Omit<ReplicationEnvelope, 'signature'> = {
        transactionId: row.transaction_id,
        sourceNodeId: row.source_node_id,
        leadershipEpoch: row.leadership_epoch,
        sequenceNumber: row.sequence_number,
        operationType: row.operation_type,
        entityType: row.entity_type,
        entityId: row.entity_id,
        payload: JSON.parse(row.payload),
        payloadChecksum: row.payload_checksum,
        schemaVersion: row.schema_version,
        committedAt: row.created_at
      };
      return {
        ...base,
        signature: signReplicationEvent(base, secret)
      };
    });
    res.json({
      success: true,
      events: envelopes,
      minOutboxSequence: getMinAvailableOutboxSequence(db)
    });
  });

  // 4. Snapshot metadata & resumable snapshot download
  async function ensureLiveSnapshot(): Promise<{ snapPath: string; metaPath: string }> {
    const dbPath = process.env.DATABASE_PATH;
    if (!dbPath || dbPath === ':memory:') {
      throw new Error('SNAPSHOT_UNAVAILABLE_IN_MEMORY');
    }
    const snapDir = path.join(os.tmpdir(), 'codepulse-snapshots');
    fs.mkdirSync(snapDir, { recursive: true });
    const snapPath = path.join(snapDir, 'latest.sqlite');
    const metaPath = path.join(snapDir, 'latest.meta.json');
    await createSqliteSnapshot(dbPath, snapPath, metaPath);
    return { snapPath, metaPath };
  }

  router.get('/snapshot/metadata', async (_req: Request, res: Response) => {
    try {
      const { metaPath } = await ensureLiveSnapshot();
      const metadata = JSON.parse(await readFile(metaPath, 'utf8'));
      res.json({ success: true, metadata });
    } catch (error: any) {
      res.status(503).json({ success: false, error: 'Snapshot unavailable.', code: error?.message || 'SNAPSHOT_ERROR' });
    }
  });

  router.get('/snapshot', async (req: Request, res: Response) => {
    try {
      const { snapPath } = await ensureLiveSnapshot();
      const data = await readFile(snapPath);
      const total = data.length;
      const range = req.header('Range');
      if (range && range.startsWith('bytes=')) {
        const [startStr, endStr] = range.replace('bytes=', '').split('-');
        const start = Math.max(0, Number(startStr || 0));
        const end = endStr ? Math.min(total - 1, Number(endStr)) : total - 1;
        if (start >= total || end < start) {
          res.status(416).set('Content-Range', `bytes */${total}`).end();
          return;
        }
        res
          .status(206)
          .set('Content-Range', `bytes ${start}-${end}/${total}`)
          .set('Accept-Ranges', 'bytes')
          .set('Content-Length', String(end - start + 1))
          .set('Content-Type', 'application/octet-stream')
          .send(data.subarray(start, end + 1));
        return;
      }
      res
        .status(200)
        .set('Accept-Ranges', 'bytes')
        .set('Content-Length', String(total))
        .set('Content-Type', 'application/octet-stream')
        .send(data);
    } catch (error: any) {
      res.status(503).json({ success: false, error: 'Snapshot transfer failed.', code: error?.message || 'SNAPSHOT_ERROR' });
    }
  });

  return router;
}
