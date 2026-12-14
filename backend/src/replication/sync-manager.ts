import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { appendFile, stat, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { closeDb, getDb } from '../db/database.js';
import { sqliteAdapter } from '../db/adapter/index.js';
import {
  computeDatabaseStateChecksum,
  getPendingOutboxCount,
  getPendingOutboxEvents,
  getRetryState,
  initializeReplicationSchema,
  markOutboxBatchAcknowledged,
  onOutboxCommit,
  recordRetryFailure,
  resetRetryState
} from '../db/replication.js';
import {
  AuthenticatedReplicationReceiver,
  signReplicationEvent,
  type ReplicationEnvelope
} from '../db/replication-receiver.js';
import { hasIncompleteRecoveryMarker, restoreSqliteSnapshot, type SnapshotMetadata } from '../db/snapshot.js';
import { createReplicationHandlers } from './handlers.js';
import { standbyLifecycle } from './standby-lifecycle.js';
import { requestMac, signPeerGetRequest } from './transport.js';

export interface SyncHealthSnapshot {
  role: string;
  peerConfigured: boolean;
  peerConnected: boolean;
  lastSuccessfulSyncAt: string | null;
  localSequence: number;
  peerSequence: number | null;
  replicationLag: number | null;
  pendingEventCount: number;
  lastCheckpointAt: string | null;
  snapshotStatus: 'idle' | 'downloading' | 'restoring' | 'verified' | 'failed';
  recoveryStatus: 'healthy' | 'recovering' | 'incomplete_recovery' | 'failed';
  retryCount: number;
  nextRetryAt: string | null;
  lastError: string | null;
  wakeProbeCount: number;
}

export class ReplicationSyncManager {
  private syncTimer: NodeJS.Timeout | null = null;
  private unsubscribeCommit: (() => void) | null = null;
  private running = false;
  private stopped = false;
  private peerConnected = false;
  private lastSuccessfulSyncAt: string | null = null;
  private peerSequence: number | null = null;
  private snapshotStatus: SyncHealthSnapshot['snapshotStatus'] = 'idle';
  private recoveryStatus: SyncHealthSnapshot['recoveryStatus'] = 'healthy';
  private wakeProbeCount = 0;
  private readonly handlers = createReplicationHandlers();

  private get peerUrl(): string | undefined {
    const raw = process.env.REPLICATION_PEER_URL;
    return raw ? raw.replace(/\/+$/, '') : undefined;
  }

  private get peerSecret(): string | undefined {
    return process.env.REPLICATION_PEER_SECRET;
  }

  private get localNodeId(): string {
    return process.env.REPLICATION_NODE_ID || process.env.HOSTNAME || 'local-node';
  }

  private get peerNodeId(): string | undefined {
    return process.env.REPLICATION_PEER_NODE_ID;
  }

  private get timeoutMs(): number {
    return Math.max(1000, Number(process.env.REPLICATION_REQUEST_TIMEOUT_MS || 4000));
  }

  private get batchDebounceMs(): number {
    return Math.max(10, Number(process.env.REPLICATION_BATCH_DEBOUNCE_MS || 50));
  }

  public start(): void {
    this.stopped = false;
    const role = process.env.NODE_ROLE || 'primary';

    if (role === 'standby') {
      standbyLifecycle.startIdleMonitor();
      if (this.peerUrl && this.peerSecret && this.peerNodeId) {
        void this.tick();
      }
      return;
    }

    // Primary: strictly event-driven. Never poll Server B when outbox is empty.
    if (!this.unsubscribeCommit) {
      this.unsubscribeCommit = onOutboxCommit(() => {
        if (!this.stopped) {
          this.scheduleSyncAttempt(this.batchDebounceMs);
        }
      });
    }

    // On startup, only schedule a sync if there are pending outbox events from before restart.
    try {
      const db = getDb();
      const pendingCount = getPendingOutboxCount(db);
      if (pendingCount > 0 && this.peerUrl && this.peerSecret) {
        const retry = getRetryState(db);
        const delayMs = retry.next_retry_at
          ? Math.max(0, new Date(retry.next_retry_at).getTime() - Date.now())
          : 0;
        this.scheduleSyncAttempt(Math.min(delayMs, 5000));
      }
    } catch {
      // DB may not be initialized yet
    }
  }

  public stop(): void {
    this.stopped = true;
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.unsubscribeCommit) {
      this.unsubscribeCommit();
      this.unsubscribeCommit = null;
    }
    standbyLifecycle.stopIdleMonitor();
  }

  public scheduleSyncAttempt(delayMs = 0): void {
    if (this.stopped || !this.peerUrl || !this.peerSecret) return;
    if (this.syncTimer) return; // Coalesce concurrent triggers into one batch
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.tick();
    }, delayMs);
  }

  public async tick(): Promise<void> {
    if (this.running || this.stopped || !this.peerUrl || !this.peerSecret) return;
    this.running = true;
    try {
      const role = process.env.NODE_ROLE || 'primary';
      if (role === 'standby') {
        await this.reconcileWithPeer();
      } else {
        await this.pushPendingEvents();
      }
    } catch (error: any) {
      this.peerConnected = false;
      const msg = error?.message ? String(error.message) : 'Replication sync error';
      try {
        const db = getDb();
        const current = getRetryState(db);
        const maxRetries = standbyLifecycle.maxRetries;
        if (current.retry_count < maxRetries) {
          const base = standbyLifecycle.retryBaseMs;
          const jitter = Math.floor(Math.random() * Math.max(20, Math.floor(base * 0.25)));
          const delayMs = Math.min(base * Math.pow(2, current.retry_count) + jitter, 60_000);
          const nextIso = new Date(Date.now() + delayMs).toISOString();
          recordRetryFailure(db, msg, nextIso);
          this.scheduleSyncAttempt(delayMs);
        } else {
          recordRetryFailure(db, `${msg} (max retries ${maxRetries} reached)`, null);
        }
      } catch {
        // Ignore DB errors during shutdown
      }
    } finally {
      this.running = false;
    }
  }

  private async signedGet(fullPath: string, extraHeaders?: Record<string, string>): Promise<Response> {
    const timestamp = String(Date.now());
    const sig = signPeerGetRequest('GET', fullPath, timestamp, this.peerSecret!);
    return fetch(`${this.peerUrl}${fullPath}`, {
      method: 'GET',
      headers: {
        'X-CodePulse-Replication-Timestamp': timestamp,
        'X-CodePulse-Replication-Auth': sig,
        'X-CodePulse-Node-Id': this.localNodeId,
        ...extraHeaders
      },
      signal: AbortSignal.timeout(this.timeoutMs)
    });
  }

  private verifyAckSignature(ackBody: Record<string, unknown>, secret: string): boolean {
    const received = typeof ackBody.ackSignature === 'string' ? ackBody.ackSignature : '';
    if (!received) return false;
    const { ackSignature: _ignored, ...payload } = ackBody;
    const expected = requestMac(payload, secret);
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(received, 'hex');
    return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
  }

  public async pushPendingEvents(): Promise<{ sent: number }> {
    if (!this.peerUrl || !this.peerSecret) return { sent: 0 };
    const db = getDb();
    const pending = getPendingOutboxEvents(db, standbyLifecycle.batchSize);

    // Strictly no idle polling or wake-up when outbox is empty
    if (pending.length === 0) {
      return { sent: 0 };
    }

    // Wake Server B on demand before pushing batch
    this.wakeProbeCount += 1;
    const wakeResult = await standbyLifecycle.ensureStandbyAwake(this.peerUrl, Math.max(this.timeoutMs, 10_000));
    if (!wakeResult.ok) {
      throw new Error(`STANDBY_WAKE_FAILED:${wakeResult.action}:${wakeResult.detail}`);
    }

    const envelopes: ReplicationEnvelope[] = pending.map((row) => {
      const base: Omit<ReplicationEnvelope, 'signature'> = {
        transactionId: row.transaction_id,
        sourceNodeId: row.source_node_id,
        leadershipEpoch: row.leadership_epoch,
        sequenceNumber: row.sequence_number,
        operationType: row.operation_type,
        entityType: row.entity_type,
        entityId: row.entity_id,
        payload: JSON.parse(row.payload),
        payloadChecksum: row.payload_checksum,
        schemaVersion: row.schema_version,
        committedAt: row.created_at
      };
      return {
        ...base,
        signature: signReplicationEvent(base, this.peerSecret!)
      };
    });

    const body = { events: envelopes };
    const timestamp = String(Date.now());
    const res = await fetch(`${this.peerUrl}/internal/replication/events/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CodePulse-Replication-Timestamp': timestamp,
        'X-CodePulse-Replication-Auth': requestMac(body, this.peerSecret),
        'X-CodePulse-Node-Id': this.localNodeId
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { code?: string };
      throw new Error(errBody.code || `PEER_HTTP_${res.status}`);
    }

    const ack = (await res.json()) as Record<string, unknown>;
    if (!this.verifyAckSignature(ack, this.peerSecret)) {
      throw new Error('INVALID_ACK_SIGNATURE');
    }

    const ackedIds = Array.isArray(ack.acknowledgedTransactionIds)
      ? (ack.acknowledgedTransactionIds as string[])
      : envelopes.map((e) => e.transactionId);

    markOutboxBatchAcknowledged(db, ackedIds);
    resetRetryState(db, wakeResult.action);
    this.peerConnected = true;
    this.peerSequence = Number(ack.appliedSequence ?? envelopes[envelopes.length - 1].sequenceNumber);
    this.lastSuccessfulSyncAt = new Date().toISOString();

    // If more pending events remain beyond batch size, schedule next batch immediately
    if (getPendingOutboxCount(db) > 0) {
      this.scheduleSyncAttempt(10);
    }

    return { sent: ackedIds.length };
  }

  public async reconcileWithPeer(): Promise<{ mode: 'up_to_date' | 'incremental' | 'snapshot'; applied: number }> {
    if (!this.peerUrl || !this.peerSecret || !this.peerNodeId) {
      throw new Error('REPLICATION_PEER_NOT_CONFIGURED');
    }
    const dbPath = process.env.DATABASE_PATH || '';
    if (hasIncompleteRecoveryMarker(dbPath)) {
      this.recoveryStatus = 'incomplete_recovery';
    }

    standbyLifecycle.setRecoveryTaskRunning(true);
    try {
      const cpRes = await this.signedGet('/internal/replication/checkpoint');
      if (!cpRes.ok) {
        throw new Error(`CHECKPOINT_FETCH_FAILED_${cpRes.status}`);
      }
      const peerCp = (await cpRes.json()) as {
        effectiveSequence: number;
        minOutboxSequence: number;
        leadershipEpoch: number;
        stateChecksum: string;
      };
      this.peerConnected = true;
      this.peerSequence = Number(peerCp.effectiveSequence || 0);

      const db = getDb();
      initializeReplicationSchema(db);
      const localState = db
        .prepare('SELECT applied_sequence, leadership_epoch FROM replication_state WHERE id = 1')
        .get() as { applied_sequence: number; leadership_epoch: number };
      const localSeq = Number(localState.applied_sequence || 0);

      if (localSeq >= this.peerSequence) {
        this.recoveryStatus = 'healthy';
        this.lastSuccessfulSyncAt = new Date().toISOString();
        return { mode: 'up_to_date', applied: 0 };
      }

      this.recoveryStatus = 'recovering';
      const needsSnapshot = peerCp.minOutboxSequence > 0 && localSeq + 1 < peerCp.minOutboxSequence;

      let applied = 0;
      let mode: 'incremental' | 'snapshot' = 'incremental';

      if (needsSnapshot && dbPath && dbPath !== ':memory:') {
        mode = 'snapshot';
        await this.recoverViaSnapshot(dbPath);
      }

      // Incremental replay of remaining events
      standbyLifecycle.beginReplicationTransaction(Math.max(1, this.peerSequence - localSeq));
      let ackSent = false;
      try {
        const receiver = new AuthenticatedReplicationReceiver(getDb(), this.peerNodeId, this.peerSecret, this.handlers);
        let cursor = Number(
          (
            getDb()
              .prepare('SELECT applied_sequence FROM replication_state WHERE id = 1')
              .get() as { applied_sequence: number }
          ).applied_sequence || 0
        );

        while (cursor < this.peerSequence) {
          const evRes = await this.signedGet(
            `/internal/replication/events?afterSequence=${cursor}&limit=${standbyLifecycle.batchSize}`
          );
          if (!evRes.ok) {
            throw new Error(`EVENTS_FETCH_FAILED_${evRes.status}`);
          }
          const data = (await evRes.json()) as { events: ReplicationEnvelope[] };
          if (!data.events || data.events.length === 0) break;

          for (const envelope of data.events) {
            const result = receiver.receive(envelope);
            if (result === 'applied') applied += 1;
            cursor = envelope.sequenceNumber;
          }
        }
        ackSent = true;
      } finally {
        standbyLifecycle.endReplicationTransaction(ackSent);
      }

      computeDatabaseStateChecksum(getDb());
      this.recoveryStatus = hasIncompleteRecoveryMarker(dbPath) ? 'incomplete_recovery' : 'healthy';
      this.lastSuccessfulSyncAt = new Date().toISOString();
      resetRetryState(getDb());
      return { mode, applied };
    } finally {
      standbyLifecycle.setRecoveryTaskRunning(false);
    }
  }

  private async recoverViaSnapshot(targetDbPath: string): Promise<void> {
    this.snapshotStatus = 'downloading';
    standbyLifecycle.setSnapshotRestoreActive(true);
    try {
      const snapDir = path.join(os.tmpdir(), 'codepulse-restore-staging');
      fs.mkdirSync(snapDir, { recursive: true });
      const partPath = path.join(snapDir, 'incoming.sqlite.part');
      const metaPath = path.join(snapDir, 'incoming.meta.json');

      const metaRes = await this.signedGet('/internal/replication/snapshot/metadata');
      if (!metaRes.ok) {
        this.snapshotStatus = 'failed';
        throw new Error(`SNAPSHOT_METADATA_FAILED_${metaRes.status}`);
      }
      const { metadata } = (await metaRes.json()) as { metadata: SnapshotMetadata };
      await writeFile(metaPath, JSON.stringify(metadata, null, 2), 'utf8');

      let existingSize = 0;
      if (fs.existsSync(partPath)) {
        existingSize = (await stat(partPath)).size;
      }

      const snapRes = await this.signedGet(
        '/internal/replication/snapshot',
        existingSize > 0 ? { Range: `bytes=${existingSize}-` } : undefined
      );
      if (!snapRes.ok && snapRes.status !== 206) {
        this.snapshotStatus = 'failed';
        throw new Error(`SNAPSHOT_DOWNLOAD_FAILED_${snapRes.status}`);
      }

      const chunk = Buffer.from(await snapRes.arrayBuffer());
      if (snapRes.status === 206 && existingSize > 0) {
        await appendFile(partPath, chunk);
      } else {
        await writeFile(partPath, chunk, { flag: 'w' });
      }

      this.snapshotStatus = 'restoring';
      closeDb();
      try {
        await restoreSqliteSnapshot(partPath, metaPath, targetDbPath);
        this.snapshotStatus = 'verified';
        await unlink(partPath).catch(() => {});
      } finally {
        sqliteAdapter.connect();
      }
    } finally {
      standbyLifecycle.setSnapshotRestoreActive(false);
    }
  }

  public getSyncHealth(): SyncHealthSnapshot {
    const db = getDb();
    initializeReplicationSchema(db);
    const state = db
      .prepare('SELECT next_sequence, applied_sequence, updated_at FROM replication_state WHERE id = 1')
      .get() as { next_sequence: number; applied_sequence: number; updated_at: string };
    const pending = db
      .prepare("SELECT COUNT(*) AS count FROM replication_outbox WHERE replication_status != 'acknowledged'")
      .get() as { count: number };
    const retry = getRetryState(db);
    const localSeq = Math.max(Number(state.applied_sequence || 0), Number(state.next_sequence || 1) - 1);
    const lag = this.peerSequence !== null ? Math.max(0, this.peerSequence - localSeq) : null;
    const dbPath = process.env.DATABASE_PATH || '';
    const incomplete = hasIncompleteRecoveryMarker(dbPath);

    return {
      role: process.env.NODE_ROLE || 'primary',
      peerConfigured: Boolean(this.peerUrl && this.peerSecret),
      peerConnected: this.peerConnected,
      lastSuccessfulSyncAt: this.lastSuccessfulSyncAt,
      localSequence: localSeq,
      peerSequence: this.peerSequence,
      replicationLag: lag,
      pendingEventCount: pending.count,
      lastCheckpointAt: state.updated_at || null,
      snapshotStatus: this.snapshotStatus,
      recoveryStatus: incomplete ? 'incomplete_recovery' : this.recoveryStatus,
      retryCount: Number(retry?.retry_count ?? 0),
      nextRetryAt: retry?.next_retry_at ?? null,
      lastError: retry?.last_error ?? null,
      wakeProbeCount: this.wakeProbeCount
    };
  }
}

export const syncManager = new ReplicationSyncManager();
