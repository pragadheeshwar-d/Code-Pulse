import { createHmac, createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AuthenticatedReplicationReceiver, signReplicationEvent, type ReplicationEnvelope } from '../src/db/replication-receiver.js';
import { initializeReplicationSchema } from '../src/db/replication.js';

function event(payload: unknown, secret = 'peer-secret', sequenceNumber = 1): ReplicationEnvelope {
  const base: Omit<ReplicationEnvelope, 'signature'> = {
    transactionId: `tx-${sequenceNumber}`, sourceNodeId: 'node-a', leadershipEpoch: 1, sequenceNumber,
    operationType: 'insert', entityType: 'receiver-test', entityId: 'one', payload,
    payloadChecksum: createHash('sha256').update(JSON.stringify({ transactionId: `tx-${sequenceNumber}`, sourceNodeId: 'node-a', leadershipEpoch: 1, sequenceNumber, operationType: 'insert', entityType: 'receiver-test', entityId: 'one', payload, schemaVersion: 1, committedAt: '2026-01-01T00:00:00.000Z' })).digest('hex'),
    schemaVersion: 1, committedAt: '2026-01-01T00:00:00.000Z'
  };
  return { ...base, signature: signReplicationEvent(base, secret) };
}

describe('authenticated SQLite replication receiver', () => {
  it('applies once, rejects duplicates/conflicts, and advances checkpoint atomically', () => {
    const db = new DatabaseSync(':memory:');
    initializeReplicationSchema(db);
    db.exec('CREATE TABLE receiver_test (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    const receiver = new AuthenticatedReplicationReceiver(db, 'node-a', 'peer-secret', new Map([
      ['receiver-test', (connection, incoming) => connection.prepare('INSERT INTO receiver_test VALUES (?, ?)').run(incoming.entityId, (incoming.payload as any).value)]
    ]));
    const first = event({ value: 'ok' });
    expect(receiver.receive(first)).toBe('applied');
    expect(receiver.receive(first)).toBe('duplicate');
    expect(db.prepare('SELECT applied_sequence FROM replication_state WHERE id = 1').get()).toEqual({ applied_sequence: 1 });
    expect(() => receiver.receive({ ...first, payloadChecksum: 'different', signature: signReplicationEvent({ ...first, payloadChecksum: 'different', signature: undefined as any } as any, 'peer-secret') })).toThrow();
    db.close();
  });

  it('blocks gaps and unknown event types without advancing state', () => {
    const db = new DatabaseSync(':memory:');
    initializeReplicationSchema(db);
    const receiver = new AuthenticatedReplicationReceiver(db, 'node-a', 'peer-secret', new Map());
    const first = event({ value: 'gap' });
    expect(() => receiver.receive(event({ value: 'gap' }, 'peer-secret', 2))).toThrow('REPLICATION_SEQUENCE_GAP');
    expect(() => receiver.receive(first)).toThrow('REPLICATION_UNKNOWN_EVENT_TYPE');
    expect(db.prepare('SELECT applied_sequence FROM replication_state WHERE id = 1').get()).toEqual({ applied_sequence: 0 });
    db.close();
  });
});
