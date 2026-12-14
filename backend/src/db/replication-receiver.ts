import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { computeReplicationChecksum, initializeReplicationSchema } from './replication.js';

export interface ReplicationEnvelope {
  transactionId: string;
  sourceNodeId: string;
  leadershipEpoch: number;
  sequenceNumber: number;
  operationType: 'insert' | 'update' | 'delete' | 'custom';
  entityType: string;
  entityId: string;
  payload: unknown;
  payloadChecksum: string;
  schemaVersion: number;
  committedAt: string;
  signature: string;
}

export type ReplicationHandler = (db: DatabaseSync, event: ReplicationEnvelope) => void;

function bodyForSigning(event: ReplicationEnvelope): string {
  const { signature: _signature, ...body } = event;
  return JSON.stringify(body);
}

function verifySignature(event: ReplicationEnvelope, secret: string): boolean {
  const expected = createHmac('sha256', secret).update(bodyForSigning(event)).digest('hex');
  const actual = Buffer.from(event.signature, 'hex');
  const wanted = Buffer.from(expected, 'hex');
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export class AuthenticatedReplicationReceiver {
  constructor(
    private readonly db: DatabaseSync,
    private readonly expectedSourceNodeId: string,
    private readonly peerSecret: string,
    private readonly handlers: ReadonlyMap<string, ReplicationHandler>,
    private readonly maxPayloadBytes = 1_048_576
  ) {
    if (!expectedSourceNodeId || !peerSecret) throw new Error('REPLICATION_RECEIVER_CONFIG_INVALID');
    initializeReplicationSchema(db);
  }

  receive(event: ReplicationEnvelope): 'applied' | 'duplicate' {
    if (
      !event.transactionId ||
      event.sourceNodeId !== this.expectedSourceNodeId ||
      event.sequenceNumber < 1 ||
      event.schemaVersion < 1 ||
      !event.committedAt
    ) {
      throw new Error('REPLICATION_EVENT_INVALID');
    }
    if (Buffer.byteLength(JSON.stringify(event.payload), 'utf8') > this.maxPayloadBytes) {
      throw new Error('REPLICATION_PAYLOAD_TOO_LARGE');
    }
    const expectedChecksum = computeReplicationChecksum(event);
    if (!verifySignature(event, this.peerSecret) || expectedChecksum !== event.payloadChecksum) {
      throw new Error('REPLICATION_AUTHENTICATION_FAILED');
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const duplicate = this.db
        .prepare('SELECT payload_checksum FROM replication_applied WHERE transaction_id = ?')
        .get(event.transactionId) as { payload_checksum?: string } | undefined;
      if (duplicate) {
        if (duplicate.payload_checksum !== event.payloadChecksum) throw new Error('REPLICATION_DUPLICATE_CONFLICT');
        this.db.exec('ROLLBACK');
        return 'duplicate';
      }

      const state = this.db
        .prepare('SELECT applied_sequence, leadership_epoch FROM replication_state WHERE id = 1')
        .get() as { applied_sequence: number; leadership_epoch: number };
      if (event.leadershipEpoch < Number(state.leadership_epoch || 0)) {
        throw new Error('REPLICATION_STALE_EPOCH');
      }
      if (event.sequenceNumber !== Number(state.applied_sequence) + 1) {
        throw new Error('REPLICATION_SEQUENCE_GAP');
      }
      const handler = this.handlers.get(event.entityType);
      if (!handler) throw new Error('REPLICATION_UNKNOWN_EVENT_TYPE');

      handler(this.db, event);

      this.db
        .prepare(
          `INSERT INTO replication_applied (transaction_id, source_node_id, leadership_epoch, sequence_number, payload_checksum, applied_at) VALUES (?, ?, ?, ?, ?, datetime('now'))`
        )
        .run(
          event.transactionId,
          event.sourceNodeId,
          event.leadershipEpoch,
          event.sequenceNumber,
          event.payloadChecksum
        );
      this.db
        .prepare(
          `UPDATE replication_state SET applied_sequence = ?, leadership_epoch = ?, updated_at = datetime('now') WHERE id = 1`
        )
        .run(event.sequenceNumber, Math.max(Number(state.leadership_epoch || 0), event.leadershipEpoch));
      this.db.exec('COMMIT');
      return 'applied';
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    }
  }
}

export function signReplicationEvent(event: Omit<ReplicationEnvelope, 'signature'>, secret: string): string {
  return createHmac('sha256', secret).update(JSON.stringify(event)).digest('hex');
}
