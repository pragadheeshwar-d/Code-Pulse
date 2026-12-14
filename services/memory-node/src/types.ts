export type NodeRole = 'leader' | 'follower' | 'candidate';

export interface PeerConfig {
  id: string;
  url: string;
}

export interface NodeConfig {
  nodeId: string;
  port: number;
  host: string;
  dbPath: string;
  peers: PeerConfig[];
  apiKey: string;
  clusterSecret: string;
  heartbeatIntervalMs: number;
  electionTimeoutMinMs: number;
  electionTimeoutMaxMs: number;
  maxBodyBytes: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

export interface MemoryRecord {
  record_id: string;
  user_id: string;
  session_id: string;
  namespace: string;
  content: string;
  metadata: Record<string, unknown>;
  version: number;
  deleted: boolean;
  created_at: string;
  updated_at: string;
  last_log_index: number;
}

export interface WriteMemoryRequest {
  record_id?: string;
  user_id: string;
  session_id?: string;
  namespace?: string;
  content: string;
  metadata?: Record<string, unknown>;
  expected_version?: number;
  deleted?: boolean;
  idempotency_key: string;
}

export interface RaftLogEntry {
  log_index: number;
  term: number;
  record_id: string;
  operation: 'write' | 'delete';
  payload_json: string;
  idempotency_key: string;
  timestamp: string;
  committed: number;
}

export interface FailoverEvent {
  id: number;
  timestamp: string;
  event_type: string;
  details: string;
}

export interface PeerStatus {
  id: string;
  url: string;
  reachable: boolean;
  last_seen: string | null;
  match_index: number;
  next_index: number;
}

export type SyncState = 'IDLE' | 'SYNCING' | 'READY' | 'FAILED';

export interface ClusterStatus {
  node_id: string;
  role: NodeRole;
  term: number;
  leader_id: string | null;
  quorum_available: boolean;
  online: boolean;
  ready: boolean;
  sync_state: SyncState;
  sync_progress_pct: number;
  last_synced_log_index: number;
  target_log_index: number;
  last_sync_at: string | null;
  sync_retry_count: number;
  last_sync_error: string | null;
  reachable_nodes: number;
  total_nodes: number;
  commit_index: number;
  last_log_index: number;
  total_records: number;
  pending_sync_entries: number;
  storage_bytes: number;
  avg_read_latency_ms: number;
  avg_write_latency_ms: number;
  last_backup_at: string | null;
  peers: PeerStatus[];
  recent_failover_events: FailoverEvent[];
}
