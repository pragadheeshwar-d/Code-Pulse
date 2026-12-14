import crypto from 'node:crypto';
import type { MemoryStorage } from './storage.js';
import type {
  ClusterStatus,
  MemoryRecord,
  NodeConfig,
  NodeRole,
  PeerStatus,
  RaftLogEntry,
  SyncState,
  WriteMemoryRequest,
} from './types.js';

export class ConsensusError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

export class RaftConsensusEngine {
  public role: NodeRole = 'follower';
  public leaderId: string | null = null;
  private peerStates = new Map<string, PeerStatus>();
  private lastHeartbeatAt = Date.now();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private electionTimer: NodeJS.Timeout | null = null;
  private syncRetryTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  private ready = true;
  private syncState: SyncState = 'READY';
  private targetLogIndex = 0;
  private syncInProgress = false;

  private readLatencies: number[] = [];
  private writeLatencies: number[] = [];
  private writeMutex: Promise<void> = Promise.resolve();

  private async withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.writeMutex;
    this.writeMutex = next;
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  constructor(
    public readonly config: NodeConfig,
    public readonly storage: MemoryStorage
  ) {
    for (const peer of config.peers) {
      this.peerStates.set(peer.id, {
        id: peer.id,
        url: peer.url,
        reachable: false,
        last_seen: null,
        match_index: 0,
        next_index: 1,
      });
    }
  }

  public start(): void {
    this.stopped = false;
    this.resetElectionTimer();
  }

  public stop(): void {
    this.stopped = true;
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.electionTimer) clearTimeout(this.electionTimer);
    if (this.syncRetryTimer) clearTimeout(this.syncRetryTimer);
    this.heartbeatTimer = null;
    this.electionTimer = null;
    this.syncRetryTimer = null;
  }

  public get totalNodes(): number {
    return 1 + this.config.peers.length;
  }

  public get quorumSize(): number {
    return Math.floor(this.totalNodes / 2) + 1;
  }

  public get reachableNodesCount(): number {
    let count = 1; // self
    for (const p of this.peerStates.values()) {
      if (p.reachable) count++;
    }
    return count;
  }

  public get quorumAvailable(): boolean {
    return this.reachableNodesCount >= this.quorumSize;
  }

  public recordReadLatency(ms: number): void {
    this.readLatencies.push(ms);
    if (this.readLatencies.length > 100) this.readLatencies.shift();
  }

  public recordWriteLatency(ms: number): void {
    this.writeLatencies.push(ms);
    if (this.writeLatencies.length > 100) this.writeLatencies.shift();
  }

  private avg(arr: number[]): number {
    if (arr.length === 0) return 0;
    return Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));
  }

  private resetElectionTimer(): void {
    if (this.stopped) return;
    if (this.electionTimer) clearTimeout(this.electionTimer);
    const delay =
      this.config.electionTimeoutMinMs +
      Math.floor(Math.random() * (this.config.electionTimeoutMaxMs - this.config.electionTimeoutMinMs));
    this.electionTimer = setTimeout(() => {
      if (this.stopped) return;
      if (this.role !== 'leader' && Date.now() - this.lastHeartbeatAt >= this.config.electionTimeoutMinMs) {
        void this.startElection();
      } else {
        this.resetElectionTimer();
      }
    }, delay);
  }

  public async startElection(): Promise<void> {
    if (this.stopped) return;
    const state = this.storage.getRaftState();
    const newTerm = state.current_term + 1;
    this.role = 'candidate';
    this.leaderId = null;
    this.storage.updateRaftState({ current_term: newTerm, voted_for: this.config.nodeId });
    this.lastHeartbeatAt = Date.now();

    const lastLog = this.storage.getLastLogIndexAndTerm();
    let votes = 1; // vote for self

    await Promise.all(
      this.config.peers.map(async (peer) => {
        try {
          const res = await this.callPeer<{ term: number; voteGranted: boolean }>(peer.url, '/internal/request-vote', {
            term: newTerm,
            candidateId: this.config.nodeId,
            lastLogIndex: lastLog.log_index,
            lastLogTerm: lastLog.term,
          });
          this.markPeerReachable(peer.id, true);
          if (res.term > newTerm) {
            this.stepDown(res.term);
            return;
          }
          if (res.voteGranted) {
            votes++;
          }
        } catch {
          this.markPeerReachable(peer.id, false);
        }
      })
    );

    if (this.role === 'candidate' && votes >= this.quorumSize) {
      this.becomeLeader(newTerm);
    } else {
      this.role = 'follower';
      this.resetElectionTimer();
    }
  }

  private becomeLeader(term: number): void {
    this.role = 'leader';
    this.leaderId = this.config.nodeId;
    const lastLogIndex = this.storage.getLastLogIndexAndTerm().log_index;
    for (const ps of this.peerStates.values()) {
      ps.next_index = lastLogIndex + 1;
      ps.match_index = 0;
    }
    this.storage.recordFailoverEvent('LEADER_ELECTED', `Node ${this.config.nodeId} elected leader for term ${term}`);
    if (this.electionTimer) clearTimeout(this.electionTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    void this.sendHeartbeats();
    this.heartbeatTimer = setInterval(() => {
      void this.sendHeartbeats();
    }, this.config.heartbeatIntervalMs);
  }

  private stepDown(newTerm: number): void {
    const wasLeader = this.role === 'leader';
    const currentTerm = this.storage.getRaftState().current_term;
    this.role = 'follower';
    this.leaderId = null;
    if (newTerm > currentTerm) {
      this.storage.updateRaftState({ current_term: newTerm, voted_for: null });
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (wasLeader) {
      this.storage.recordFailoverEvent('LEADER_STEP_DOWN', `Node ${this.config.nodeId} stepped down at term ${newTerm}`);
    }
    this.resetElectionTimer();
  }

  private markPeerReachable(peerId: string, reachable: boolean): void {
    if (this.stopped) return;
    const prev = this.peerStates.get(peerId);
    if (!prev) return;
    if (prev.reachable !== reachable) {
      this.storage.recordFailoverEvent(
        reachable ? 'PEER_RECOVERED' : 'PEER_UNREACHABLE',
        `Peer ${peerId} is now ${reachable ? 'reachable' : 'unreachable'}`
      );
    }
    prev.reachable = reachable;
    if (reachable) {
      prev.last_seen = new Date().toISOString();
    }
  }

  public async sendHeartbeats(): Promise<void> {
    if (this.stopped || this.role !== 'leader') return;
    const state = this.storage.getRaftState();

    await Promise.all(
      this.config.peers.map(async (peer) => {
        const peerState = this.peerStates.get(peer.id)!;
        const prevLogIndex = Math.max(0, peerState.next_index - 1);
        const prevEntry = prevLogIndex > 0 ? this.storage.getLogEntry(prevLogIndex) : undefined;
        const prevLogTerm = prevEntry?.term ?? 0;
        const entries = this.storage.getLogEntriesAfter(prevLogIndex, 100);
        try {
          const res = await this.callPeer<{ term: number; success: boolean; matchIndex: number; conflictIndex?: number }>(
            peer.url,
            '/internal/append-entries',
            {
              term: state.current_term,
              leaderId: this.config.nodeId,
              prevLogIndex,
              prevLogTerm,
              leaderCommit: state.commit_index,
              entries,
            }
          );
          this.markPeerReachable(peer.id, true);
          if (res.term > state.current_term) {
            this.stepDown(res.term);
            return;
          }
          if (res.success) {
            peerState.match_index = Math.max(peerState.match_index, res.matchIndex);
            peerState.next_index = peerState.match_index + 1;
          } else {
            peerState.next_index = Math.max(1, res.conflictIndex ?? peerState.next_index - 1);
          }
        } catch {
          this.markPeerReachable(peer.id, false);
        }
      })
    );
  }

  public handleRequestVote(req: {
    term: number;
    candidateId: string;
    lastLogIndex: number;
    lastLogTerm: number;
  }): { term: number; voteGranted: boolean } {
    const state = this.storage.getRaftState();
    if (req.term < state.current_term) {
      return { term: state.current_term, voteGranted: false };
    }
    if (req.term > state.current_term) {
      this.stepDown(req.term);
    }
    const updatedState = this.storage.getRaftState();
    const lastLog = this.storage.getLastLogIndexAndTerm();
    const logIsUpToDate =
      req.lastLogTerm > lastLog.term ||
      (req.lastLogTerm === lastLog.term && req.lastLogIndex >= lastLog.log_index);

    const canVote = updatedState.voted_for === null || updatedState.voted_for === req.candidateId;
    if (canVote && logIsUpToDate) {
      this.storage.updateRaftState({ voted_for: req.candidateId });
      this.lastHeartbeatAt = Date.now();
      this.resetElectionTimer();
      return { term: updatedState.current_term, voteGranted: true };
    }
    return { term: updatedState.current_term, voteGranted: false };
  }

  public handleAppendEntries(req: {
    term: number;
    leaderId: string;
    prevLogIndex?: number;
    prevLogTerm?: number;
    leaderCommit: number;
    entries: RaftLogEntry[];
  }): { term: number; success: boolean; matchIndex: number; conflictIndex?: number } {
    const state = this.storage.getRaftState();
    const lastIdx = this.storage.getLastLogIndexAndTerm().log_index;
    if (req.term < state.current_term) {
      return { term: state.current_term, success: false, matchIndex: lastIdx };
    }
    if (req.term > state.current_term || this.role !== 'follower') {
      this.stepDown(req.term);
    }
    this.leaderId = req.leaderId;
    this.lastHeartbeatAt = Date.now();
    this.resetElectionTimer();

    if (typeof req.prevLogIndex !== 'number' || typeof req.prevLogTerm !== 'number' || req.prevLogIndex < 0) {
      return { term: this.storage.getRaftState().current_term, success: false, matchIndex: lastIdx, conflictIndex: 1 };
    }

    const prevLogIndex = req.prevLogIndex;
    const prevLogTerm = req.prevLogTerm;
    if (prevLogIndex > 0) {
      const prevEntry = this.storage.getLogEntry(prevLogIndex);
      if (!prevEntry || prevEntry.term !== prevLogTerm) {
        return {
          term: this.storage.getRaftState().current_term,
          success: false,
          matchIndex: lastIdx,
          conflictIndex: prevEntry ? prevEntry.log_index : lastIdx + 1,
        };
      }
    }

    let expectedIndex = prevLogIndex + 1;
    for (const entry of req.entries) {
      if (entry.log_index !== expectedIndex) {
        return {
          term: this.storage.getRaftState().current_term,
          success: false,
          matchIndex: lastIdx,
          conflictIndex: expectedIndex,
        };
      }
      const existing = this.storage.getLogEntry(entry.log_index);
      if (existing) {
        if (existing.committed === 1 && existing.term !== entry.term) {
          return {
            term: this.storage.getRaftState().current_term,
            success: false,
            matchIndex: lastIdx,
            conflictIndex: entry.log_index,
          };
        }
        if (existing.term !== entry.term) {
          this.storage.truncateLogFrom(entry.log_index);
        }
      }
      if (!existing || existing.committed === 0) {
        this.storage.appendLogEntry(entry);
      }
      expectedIndex++;
    }

    const updatedLastIdx = this.storage.getLastLogIndexAndTerm().log_index;
    if (req.leaderCommit > state.commit_index) {
      this.storage.markCommittedUpTo(Math.min(req.leaderCommit, updatedLastIdx));
    }

    if (req.leaderCommit > updatedLastIdx) {
      this.ready = false;
      this.syncState = 'SYNCING';
      this.targetLogIndex = Math.max(this.targetLogIndex, req.leaderCommit);
      this.scheduleAutoSync(0);
    } else if (!this.syncInProgress && this.storage.getRaftState().commit_index >= req.leaderCommit) {
      this.ready = true;
      this.syncState = 'READY';
      this.targetLogIndex = Math.max(this.targetLogIndex, req.leaderCommit);
      this.storage.updateSyncCheckpoint({
        last_synced_log_index: updatedLastIdx,
        last_synced_term: this.storage.getLastLogIndexAndTerm().term,
        last_sync_at: new Date().toISOString(),
        sync_retry_count: 0,
        last_sync_error: null,
      });
    }

    return { term: this.storage.getRaftState().current_term, success: true, matchIndex: updatedLastIdx };
  }

  public async writeMemory(req: WriteMemoryRequest): Promise<MemoryRecord> {
    const start = Date.now();
    try {
      if (!req.user_id || typeof req.user_id !== 'string') {
        throw new ConsensusError(400, 'INVALID_INPUT', 'user_id is required');
      }
      if (!req.idempotency_key || typeof req.idempotency_key !== 'string') {
        throw new ConsensusError(400, 'INVALID_INPUT', 'idempotency_key is required');
      }
      if (!req.deleted && (typeof req.content !== 'string' || req.content.length === 0)) {
        throw new ConsensusError(400, 'INVALID_INPUT', 'content is required for writes');
      }

      // If not leader, forward to leader if known
      if (this.role !== 'leader') {
        if (this.leaderId && this.leaderId !== this.config.nodeId) {
          const leaderPeer = this.config.peers.find((p) => p.id === this.leaderId);
          if (leaderPeer) {
            return await this.forwardWriteToLeader(leaderPeer.url, req);
          }
        }
        throw new ConsensusError(503, 'NO_LEADER', 'No leader currently elected; retry shortly');
      }

      return await this.withWriteLock(async () => {
        // Re-check leadership inside write lock
        if (this.role !== 'leader') {
          throw new ConsensusError(503, 'NO_LEADER', 'No leader currently elected; retry shortly');
        }

        // Idempotency check
        const existingLog = this.storage.getLogByIdempotencyKey(req.idempotency_key);
        if (existingLog && existingLog.committed === 1) {
          return JSON.parse(existingLog.payload_json) as MemoryRecord;
        }

        const now = new Date().toISOString();
        const recordId = req.record_id ?? crypto.randomUUID();
        const existingRecord = this.storage.getRecord(recordId);

        if (req.expected_version !== undefined) {
          const currentVersion = existingRecord?.version ?? 0;
          if (req.expected_version !== currentVersion) {
            throw new ConsensusError(
              409,
              'VERSION_CONFLICT',
              `Expected version ${req.expected_version}, but current version is ${currentVersion}`
            );
          }
        }

        const nextVersion = existingRecord ? existingRecord.version + 1 : 1;
        const lastLog = this.storage.getLastLogIndexAndTerm();
        const logIndex = lastLog.log_index + 1;
        const leaderTerm = this.storage.getRaftState().current_term;

        const record: MemoryRecord = {
          record_id: recordId,
          user_id: req.user_id,
          session_id: req.session_id ?? 'default',
          namespace: req.namespace ?? 'default',
          content: req.deleted ? existingRecord?.content ?? '' : req.content,
          metadata: req.metadata ?? existingRecord?.metadata ?? {},
          version: nextVersion,
          deleted: Boolean(req.deleted),
          created_at: existingRecord?.created_at ?? now,
          updated_at: now,
          last_log_index: logIndex,
        };

        const entry: RaftLogEntry = {
          log_index: logIndex,
          term: leaderTerm,
          record_id: recordId,
          operation: req.deleted ? 'delete' : 'write',
          payload_json: JSON.stringify(record),
          idempotency_key: req.idempotency_key,
          timestamp: now,
          committed: 0,
        };

        this.storage.appendLogEntry(entry);

        // Replicate to peers with prevLogIndex/prevLogTerm and backtracking
        let acks = 1; // self
        await Promise.all(
          this.config.peers.map(async (peer) => {
            const ps = this.peerStates.get(peer.id)!;
            for (let attempt = 0; attempt < 3; attempt++) {
              const prevLogIndex = Math.max(0, ps.next_index - 1);
              const prevEntry = prevLogIndex > 0 ? this.storage.getLogEntry(prevLogIndex) : undefined;
              const prevLogTerm = prevEntry?.term ?? 0;
              const entries = this.storage.getLogEntriesAfter(prevLogIndex, 100);
              try {
                const res = await this.callPeer<{
                  term: number;
                  success: boolean;
                  matchIndex: number;
                  conflictIndex?: number;
                }>(peer.url, '/internal/append-entries', {
                  term: leaderTerm,
                  leaderId: this.config.nodeId,
                  prevLogIndex,
                  prevLogTerm,
                  leaderCommit: this.storage.getRaftState().commit_index,
                  entries,
                });
                this.markPeerReachable(peer.id, true);
                if (res.term > leaderTerm) {
                  this.stepDown(res.term);
                  return;
                }
                if (res.success) {
                  ps.match_index = Math.max(ps.match_index, res.matchIndex);
                  ps.next_index = ps.match_index + 1;
                  if (res.matchIndex >= logIndex) {
                    acks++;
                  }
                  return;
                }
                ps.next_index = Math.max(1, res.conflictIndex ?? ps.next_index - 1);
              } catch {
                this.markPeerReachable(peer.id, false);
                return;
              }
            }
          })
        );

        // Stale-leader check: verify still leader in the same term before committing
        const currentTerm = this.storage.getRaftState().current_term;
        const storedEntry = this.storage.getLogEntry(logIndex);
        if (this.role !== 'leader' || currentTerm !== leaderTerm || !storedEntry || storedEntry.term !== leaderTerm) {
          throw new ConsensusError(503, 'LEADERSHIP_LOST', 'Leader stepped down during replication');
        }

        if (acks < this.quorumSize) {
          throw new ConsensusError(
            503,
            'QUORUM_UNAVAILABLE',
            `Write rejected: only ${acks}/${this.totalNodes} nodes acknowledged (quorum ${this.quorumSize} required)`
          );
        }

        this.storage.markCommittedUpTo(logIndex);
        void this.sendHeartbeats();
        return record;
      });
    } finally {
      this.recordWriteLatency(Date.now() - start);
    }
  }

  public scheduleAutoSync(delayMs = 0): void {
    if (this.stopped || this.syncInProgress) return;
    if (this.syncRetryTimer) {
      clearTimeout(this.syncRetryTimer);
      this.syncRetryTimer = null;
    }
    this.syncRetryTimer = setTimeout(() => {
      this.syncRetryTimer = null;
      void this.runAutoSync();
    }, delayMs);
  }

  public async runAutoSync(): Promise<{ synced_peers: number; commit_index: number }> {
    if (this.stopped) {
      return { synced_peers: 0, commit_index: this.storage.getRaftState().commit_index };
    }
    if (this.syncInProgress) {
      return { synced_peers: this.reachableNodesCount - 1, commit_index: this.storage.getRaftState().commit_index };
    }

    this.syncInProgress = true;
    try {
      if (this.role === 'leader') {
        await this.sendHeartbeats();
        const lastLog = this.storage.getLastLogIndexAndTerm();
        this.storage.updateSyncCheckpoint({
          last_synced_log_index: lastLog.log_index,
          last_synced_term: lastLog.term,
          last_sync_at: new Date().toISOString(),
          sync_retry_count: 0,
          last_sync_error: null,
        });
        this.ready = true;
        this.syncState = 'READY';
        this.targetLogIndex = lastLog.log_index;
        return {
          synced_peers: this.reachableNodesCount - 1,
          commit_index: this.storage.getRaftState().commit_index,
        };
      }

      const leaderPeer = this.leaderId ? this.config.peers.find((p) => p.id === this.leaderId) : undefined;
      if (!leaderPeer) {
        throw new Error('No leader available for synchronization');
      }

      this.syncState = 'SYNCING';
      this.ready = false;

      // Resume from last durable checkpoint or local log index
      const checkpoint = this.storage.getSyncCheckpoint();
      let afterIndex = Math.max(
        checkpoint.last_synced_log_index,
        this.storage.getLastLogIndexAndTerm().log_index
      );
      let leaderCommitIndex = 0;

      while (!this.stopped) {
        const res = await this.callPeer<{ entries: RaftLogEntry[]; commitIndex: number }>(
          leaderPeer.url,
          '/internal/sync-request',
          { afterIndex }
        );
        leaderCommitIndex = res.commitIndex;
        this.targetLogIndex = Math.max(this.targetLogIndex, leaderCommitIndex);

        if (res.entries.length === 0) {
          break;
        }

        for (const entry of res.entries) {
          const existing = this.storage.getLogEntry(entry.log_index);
          if (!existing || existing.committed === 0) {
            this.storage.appendLogEntry(entry);
          }
          afterIndex = Math.max(afterIndex, entry.log_index);
        }

        this.storage.markCommittedUpTo(Math.min(leaderCommitIndex, afterIndex));
        const lastLog = this.storage.getLastLogIndexAndTerm();
        this.storage.updateSyncCheckpoint({
          last_synced_log_index: lastLog.log_index,
          last_synced_term: lastLog.term,
        });

        if (afterIndex >= leaderCommitIndex) {
          break;
        }
      }

      const finalState = this.storage.getRaftState();
      const finalLog = this.storage.getLastLogIndexAndTerm();
      if (finalState.commit_index < leaderCommitIndex) {
        throw new Error(
          `Sync incomplete: local commit_index=${finalState.commit_index} < leader=${leaderCommitIndex}`
        );
      }

      this.storage.updateSyncCheckpoint({
        last_synced_log_index: finalLog.log_index,
        last_synced_term: finalLog.term,
        last_sync_at: new Date().toISOString(),
        sync_retry_count: 0,
        last_sync_error: null,
      });
      this.ready = true;
      this.syncState = 'READY';
      this.storage.recordFailoverEvent(
        'AUTO_SYNC_COMPLETE',
        `Node ${this.config.nodeId} synchronized up to log_index=${finalLog.log_index}`
      );

      return {
        synced_peers: this.reachableNodesCount - 1,
        commit_index: finalState.commit_index,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      const checkpoint = this.storage.getSyncCheckpoint();
      const nextRetry = checkpoint.sync_retry_count + 1;
      this.storage.updateSyncCheckpoint({
        sync_retry_count: nextRetry,
        last_sync_error: msg,
      });
      this.ready = false;
      this.syncState = 'FAILED';
      this.storage.recordFailoverEvent(
        'AUTO_SYNC_ERROR',
        `Node ${this.config.nodeId} sync failed (attempt ${nextRetry}): ${msg}`
      );

      // Exponential backoff: 100ms, 200ms, 400ms, ... capped at 5000ms
      const backoffMs = Math.min(100 * Math.pow(2, nextRetry - 1), 5000);
      this.scheduleAutoSync(backoffMs);
      return {
        synced_peers: this.reachableNodesCount - 1,
        commit_index: this.storage.getRaftState().commit_index,
      };
    } finally {
      this.syncInProgress = false;
    }
  }

  public async triggerSync(): Promise<{ synced_peers: number; commit_index: number }> {
    return this.runAutoSync();
  }

  public getClusterStatus(): ClusterStatus {
    const state = this.storage.getRaftState();
    const lastLog = this.storage.getLastLogIndexAndTerm();
    const checkpoint = this.storage.getSyncCheckpoint();
    const targetIdx = Math.max(this.targetLogIndex, lastLog.log_index);
    const progressPct = targetIdx === 0 ? 100 : Math.min(100, Math.round((state.commit_index / targetIdx) * 100));

    return {
      node_id: this.config.nodeId,
      role: this.role,
      term: state.current_term,
      leader_id: this.leaderId,
      quorum_available: this.quorumAvailable,
      online: !this.stopped,
      ready: this.ready,
      sync_state: this.syncState,
      sync_progress_pct: progressPct,
      last_synced_log_index: checkpoint.last_synced_log_index,
      target_log_index: targetIdx,
      last_sync_at: checkpoint.last_sync_at,
      sync_retry_count: checkpoint.sync_retry_count,
      last_sync_error: checkpoint.last_sync_error,
      reachable_nodes: this.reachableNodesCount,
      total_nodes: this.totalNodes,
      commit_index: state.commit_index,
      last_log_index: lastLog.log_index,
      total_records: this.storage.getTotalRecordsCount(),
      pending_sync_entries: Math.max(0, lastLog.log_index - state.last_applied),
      storage_bytes: this.storage.getStorageBytes(),
      avg_read_latency_ms: this.avg(this.readLatencies),
      avg_write_latency_ms: this.avg(this.writeLatencies),
      last_backup_at: state.last_backup_at,
      peers: Array.from(this.peerStates.values()),
      recent_failover_events: this.storage.getRecentFailoverEvents(15),
    };
  }

  private async forwardWriteToLeader(leaderUrl: string, req: WriteMemoryRequest): Promise<MemoryRecord> {
    const res = await fetch(`${leaderUrl}/memory/write`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.config.apiKey,
      },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(4000),
    });
    const data = (await res.json()) as { record?: MemoryRecord; error?: string; code?: string };
    if (!res.ok) {
      throw new ConsensusError(res.status, data.code ?? 'FORWARD_ERROR', data.error ?? 'Leader write failed');
    }
    return data.record!;
  }

  private async callPeer<T>(peerUrl: string, path: string, body: unknown): Promise<T> {
    const res = await fetch(`${peerUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cluster-secret': this.config.clusterSecret,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) {
      throw new Error(`Peer ${peerUrl}${path} returned ${res.status}`);
    }
    return (await res.json()) as T;
  }
}
