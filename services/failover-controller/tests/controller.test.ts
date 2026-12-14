import { describe, expect, it } from 'vitest';
import { checksumTransaction, verifyTransaction, ReplicationLedger } from '../src/replication.js';
import { OwnershipManager } from '../src/ownership.js';
import { TwoNodeSimulation } from '../src/simulator.js';

describe('failover safety core', () => {
  it('rejects expired fencing tokens', () => {
    const manager = new OwnershipManager();
    const lease = manager.acquire('A', 0, 10);
    expect(() => manager.assertWrite('A', lease.epoch, lease.fencingToken, 11)).toThrow('FENCED_WRITE_REJECTED');
  });

  it('verifies ordering and suppresses duplicates', () => {
    const body = { transactionId: 't1', sourceNodeId: 'A', sequence: 1, schemaVersion: 1, committedAt: new Date().toISOString(), payload: { x: 1 } };
    const tx = { ...body, checksum: checksumTransaction(body) };
    expect(verifyTransaction(tx)).toBe(true);
    const ledger = new ReplicationLedger();
    expect(ledger.apply(tx)).toBe('applied');
    expect(ledger.apply(tx)).toBe('duplicate');
  });

  it('replicates before alternating A to B', () => {
    const simulation = new TwoNodeSimulation();
    simulation.startPrimary('A');
    simulation.commitAndReplicate({ userId: 'u1', value: 'safe' });
    expect(simulation.ledgers.B.sequence).toBe(1);
    expect(simulation.failover('B').activeNodeId).toBe('B');
  });
});
