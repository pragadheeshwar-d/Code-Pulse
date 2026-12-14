import { checksumTransaction, ReplicationLedger } from './replication.js';
import { OwnershipManager } from './ownership.js';
import type { ControllerSnapshot, ReplicationTransaction } from './types.js';

export class TwoNodeSimulation {
  public readonly ownership = new OwnershipManager();
  public readonly ledgers = { A: new ReplicationLedger(), B: new ReplicationLedger() };
  private state: ControllerSnapshot = { state: 'SAFE_STOP', activeNodeId: null, lease: null, lastTransitionAt: new Date().toISOString(), reason: 'not started' };
  private sequence = 0;

  public startPrimary(nodeId: 'A' | 'B'): ControllerSnapshot {
    const lease = this.ownership.acquire(nodeId);
    return this.transition(nodeId === 'A' ? 'PRIMARY_ACTIVE' : 'SECONDARY_ACTIVE', nodeId, lease, 'initial activation');
  }

  public commitAndReplicate(payload: unknown): ReplicationTransaction {
    if (!this.state.activeNodeId || !this.state.lease) throw new Error('No active primary');
    this.ownership.assertWrite(this.state.activeNodeId, this.state.lease.epoch, this.state.lease.fencingToken);
    const body = { transactionId: `${this.state.activeNodeId}-${this.sequence + 1}`, sourceNodeId: this.state.activeNodeId, sequence: this.sequence + 1, schemaVersion: 1, committedAt: new Date().toISOString(), payload };
    const tx = { ...body, checksum: checksumTransaction(body) };
    this.sequence++;
    const standby = this.state.activeNodeId === 'A' ? this.ledgers.B : this.ledgers.A;
    standby.apply(tx);
    return tx;
  }

  public failover(to: 'A' | 'B'): ControllerSnapshot {
    if (!this.state.activeNodeId || to === this.state.activeNodeId) throw new Error('Invalid failover target');
    const target = to === 'A' ? this.ledgers.A : this.ledgers.B;
    if (target.sequence !== this.sequence) throw new Error('Standby is not fully synchronized');
    this.state = { ...this.state, state: 'FAILOVER_PREPARING', reason: 'source fenced' };
    this.ownership.fence(this.state.activeNodeId!);
    const lease = this.ownership.acquire(to);
    return this.transition(to === 'A' ? 'PRIMARY_ACTIVE' : 'SECONDARY_ACTIVE', to, lease, 'synchronized failover');
  }

  public get snapshot(): ControllerSnapshot { return this.state; }
  private transition(state: ControllerSnapshot['state'], activeNodeId: string, lease: ControllerSnapshot['lease'], reason: string): ControllerSnapshot {
    this.state = { state, activeNodeId, lease, lastTransitionAt: new Date().toISOString(), reason };
    return this.state;
  }
}
