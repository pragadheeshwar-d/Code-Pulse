import { randomUUID } from 'node:crypto';
import type { OwnershipLease } from './types.js';

export class OwnershipManager {
  private epoch = 0;
  private lease: OwnershipLease | null = null;

  public acquire(nodeId: string, now = Date.now(), ttlMs = 30_000): OwnershipLease {
    if (this.lease && this.lease.expiresAt > now && this.lease.holderNodeId !== nodeId) {
      throw new Error(`Ownership held by ${this.lease.holderNodeId}`);
    }
    this.epoch = Math.max(this.epoch + 1, this.lease?.epoch ?? 0);
    this.lease = { holderNodeId: nodeId, epoch: this.epoch, fencingToken: randomUUID(), expiresAt: now + ttlMs };
    return this.lease;
  }

  public renew(nodeId: string, epoch: number, fencingToken: string, now = Date.now(), ttlMs = 30_000): OwnershipLease {
    this.assertWrite(nodeId, epoch, fencingToken, now);
    this.lease = { ...this.lease!, expiresAt: now + ttlMs };
    return this.lease;
  }

  public assertWrite(nodeId: string, epoch: number, fencingToken: string, now = Date.now()): void {
    if (!this.lease || this.lease.expiresAt <= now || this.lease.holderNodeId !== nodeId || this.lease.epoch !== epoch || this.lease.fencingToken !== fencingToken) {
      throw new Error('FENCED_WRITE_REJECTED');
    }
  }

  public expire(now = Date.now()): void {
    if (this.lease && this.lease.expiresAt <= now) this.lease = null;
  }

  public fence(nodeId: string): void {
    if (this.lease?.holderNodeId === nodeId) this.lease = null;
  }

  public get current(): OwnershipLease | null { return this.lease; }
}
