import type { Context } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { AppEnv } from '../types';
import {
  acquireD1Lease,
  assertD1Lease,
  renewD1Lease,
  type OwnershipLease
} from './ownership';
import type { ReplicationContext } from './replication';

declare const trustedOwnershipBrand: unique symbol;

/**
 * A request-local, non-serializable view of an authority-validated lease.
 * The plaintext fencing token is deliberately not part of this value.
 */
export interface TrustedOwnershipContext {
  readonly [trustedOwnershipBrand]: true;
  readonly nodeId: string;
  readonly leaseId: string;
  readonly leadershipEpoch: number;
  readonly fencingTokenHash: string;
  readonly expiresAt: number;
  readonly authorityValidatedAt: number;
}

function sha256Hex(value: string): Promise<string> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)).then((digest) =>
    Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
  );
}

async function contextFromLease(lease: OwnershipLease, now: number): Promise<TrustedOwnershipContext> {
  return {
    [trustedOwnershipBrand]: true,
    nodeId: lease.holderNodeId,
    leaseId: `${lease.holderNodeId}:${lease.epoch}`,
    leadershipEpoch: lease.epoch,
    fencingTokenHash: await sha256Hex(lease.fencingToken),
    expiresAt: lease.expiresAt,
    authorityValidatedAt: now
  };
}

/**
 * Internal authority integration. It is intentionally not a public route or
 * header parser. The provider retains the plaintext lease only in memory so
 * it can revalidate the token against D1 before a mutation is prepared.
 */
export class D1TrustedOwnershipProvider {
  private lease: OwnershipLease | null = null;

  constructor(
    private readonly db: D1Database,
    private readonly nodeId: string,
    private readonly ttlMs = 30_000
  ) {
    if (!nodeId.trim()) throw new Error('INVALID_NODE_ID');
  }

  async acquire(now = Date.now()): Promise<TrustedOwnershipContext> {
    const lease = await acquireD1Lease(this.db, this.nodeId, now, this.ttlMs);
    this.lease = lease;
    return contextFromLease(lease, now);
  }

  async renew(now = Date.now()): Promise<TrustedOwnershipContext> {
    if (!this.lease) throw new Error('OWNERSHIP_CONTEXT_UNAVAILABLE');
    this.lease = await renewD1Lease(this.db, this.lease, now, this.ttlMs);
    return contextFromLease(this.lease, now);
  }

  async getContext(now = Date.now()): Promise<TrustedOwnershipContext> {
    if (!this.lease || this.lease.expiresAt <= now) {
      this.lease = null;
      throw new Error('OWNERSHIP_CONTEXT_UNAVAILABLE');
    }
    await assertD1Lease(this.db, this.lease, this.nodeId, now);
    return contextFromLease(this.lease, now);
  }

  async assertContext(context: TrustedOwnershipContext, now = Date.now()): Promise<void> {
    if (!this.lease || context[trustedOwnershipBrand] !== true || context.nodeId !== this.nodeId ||
        context.expiresAt <= now || context.authorityValidatedAt > now ||
        context.leadershipEpoch !== this.lease.epoch || context.leaseId !== `${this.lease.holderNodeId}:${this.lease.epoch}` ||
        context.fencingTokenHash !== await sha256Hex(this.lease.fencingToken)) {
      throw new Error('FENCED_WRITE_REJECTED');
    }
    await assertD1Lease(this.db, this.lease, this.nodeId, now);
  }

  invalidate(): void {
    this.lease = null;
  }
}

export async function toReplicationContext(
  provider: D1TrustedOwnershipProvider,
  targetNodeId: string,
  now = Date.now()
): Promise<ReplicationContext> {
  const context = await provider.getContext(now);
  await provider.assertContext(context, now);
  if (!targetNodeId.trim()) throw new Error('INVALID_TARGET_NODE_ID');
  return {
    sourceNodeId: context.nodeId,
    targetNodeId,
    leadershipEpoch: context.leadershipEpoch,
    fencingTokenHash: context.fencingTokenHash,
    schemaVersion: 1
  };
}

/**
 * Explicit opt-in middleware for an internally configured route/job. It does
 * not acquire a lease, inspect user credentials, or accept request metadata.
 */
export function requireTrustedOwnership(provider: D1TrustedOwnershipProvider) {
  return async (c: Context<AppEnv>, next: () => Promise<void>) => {
    try {
      const context = await provider.getContext();
      c.set('ownershipContext', context);
      await next();
    } catch {
      return c.json({ success: false, error: 'Write authority unavailable.', code: 'WRITE_AUTHORITY_UNAVAILABLE' }, 503);
    }
  };
}
