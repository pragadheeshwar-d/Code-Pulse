export type NodeRole = 'primary' | 'standby' | 'fenced' | 'unknown';
export type ControllerState = 'PRIMARY_ACTIVE' | 'FAILOVER_PREPARING' | 'SECONDARY_ACTIVE' | 'RECOVERY_SYNCING' | 'FAILBACK_PREPARING' | 'SAFE_STOP';

export interface NodeStatus {
  nodeId: string;
  role: NodeRole;
  healthy: boolean;
  ready: boolean;
  epoch: number;
  lastAppliedSequence: number;
  replicationLag: number;
  appVersion: string;
  observedAt: string;
}

export interface ReplicationTransaction {
  transactionId: string;
  sourceNodeId: string;
  sequence: number;
  schemaVersion: number;
  committedAt: string;
  payload: unknown;
  checksum: string;
}

export interface OwnershipLease {
  holderNodeId: string;
  epoch: number;
  fencingToken: string;
  expiresAt: number;
}

export interface ControllerSnapshot {
  state: ControllerState;
  activeNodeId: string | null;
  lease: OwnershipLease | null;
  lastTransitionAt: string;
  reason: string;
}
