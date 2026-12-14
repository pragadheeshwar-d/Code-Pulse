import { createHash } from 'node:crypto';
import type { ReplicationTransaction } from './types.js';

export function checksumTransaction(tx: Omit<ReplicationTransaction, 'checksum'>): string {
  return createHash('sha256').update(JSON.stringify(tx)).digest('hex');
}

export function verifyTransaction(tx: ReplicationTransaction): boolean {
  const { checksum, ...body } = tx;
  return checksum === checksumTransaction(body);
}

export class ReplicationLedger {
  private readonly applied = new Set<string>();
  private lastSequence = 0;

  public apply(tx: ReplicationTransaction): 'applied' | 'duplicate' {
    if (!verifyTransaction(tx)) throw new Error(`Transaction checksum mismatch: ${tx.transactionId}`);
    if (this.applied.has(tx.transactionId)) return 'duplicate';
    if (tx.sequence !== this.lastSequence + 1) {
      throw new Error(`Replication sequence gap: expected ${this.lastSequence + 1}, received ${tx.sequence}`);
    }
    this.applied.add(tx.transactionId);
    this.lastSequence = tx.sequence;
    return 'applied';
  }

  public get sequence(): number { return this.lastSequence; }
  public has(transactionId: string): boolean { return this.applied.has(transactionId); }
}
