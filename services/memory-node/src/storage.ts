import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { FailoverEvent, MemoryRecord, RaftLogEntry } from './types.js';

export class MemoryStorage {
  public db: DatabaseSync;
  public dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.init();
  }

  private init(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS memory_records (
        record_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL DEFAULT 'default',
        namespace TEXT NOT NULL DEFAULT 'default',
        content TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        version INTEGER NOT NULL DEFAULT 1,
        deleted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_log_index INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_memory_user_session
        ON memory_records(user_id, session_id, deleted);

      CREATE INDEX IF NOT EXISTS idx_memory_updated
        ON memory_records(updated_at DESC);

      CREATE TABLE IF NOT EXISTS raft_log (
        log_index INTEGER PRIMARY KEY,
        term INTEGER NOT NULL,
        record_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        timestamp TEXT NOT NULL,
        committed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS raft_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        current_term INTEGER NOT NULL DEFAULT 0,
        voted_for TEXT,
        commit_index INTEGER NOT NULL DEFAULT 0,
        last_applied INTEGER NOT NULL DEFAULT 0,
        last_backup_at TEXT
      );

      INSERT OR IGNORE INTO raft_state (id, current_term, voted_for, commit_index, last_applied)
      VALUES (1, 0, NULL, 0, 0);

      CREATE TABLE IF NOT EXISTS failover_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        event_type TEXT NOT NULL,
        details TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_checkpoint (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_synced_log_index INTEGER NOT NULL DEFAULT 0,
        last_synced_term INTEGER NOT NULL DEFAULT 0,
        last_sync_at TEXT,
        sync_retry_count INTEGER NOT NULL DEFAULT 0,
        last_sync_error TEXT
      );

      INSERT OR IGNORE INTO sync_checkpoint (id, last_synced_log_index, last_synced_term, sync_retry_count)
      VALUES (1, 0, 0, 0);
    `);
  }

  public getSyncCheckpoint(): {
    last_synced_log_index: number;
    last_synced_term: number;
    last_sync_at: string | null;
    sync_retry_count: number;
    last_sync_error: string | null;
  } {
    return this.db
      .prepare(
        'SELECT last_synced_log_index, last_synced_term, last_sync_at, sync_retry_count, last_sync_error FROM sync_checkpoint WHERE id = 1'
      )
      .get() as {
      last_synced_log_index: number;
      last_synced_term: number;
      last_sync_at: string | null;
      sync_retry_count: number;
      last_sync_error: string | null;
    };
  }

  public updateSyncCheckpoint(fields: {
    last_synced_log_index?: number;
    last_synced_term?: number;
    last_sync_at?: string | null;
    sync_retry_count?: number;
    last_sync_error?: string | null;
  }): void {
    const current = this.getSyncCheckpoint();
    const next = {
      last_synced_log_index: fields.last_synced_log_index ?? current.last_synced_log_index,
      last_synced_term: fields.last_synced_term ?? current.last_synced_term,
      last_sync_at: fields.last_sync_at !== undefined ? fields.last_sync_at : current.last_sync_at,
      sync_retry_count: fields.sync_retry_count ?? current.sync_retry_count,
      last_sync_error: fields.last_sync_error !== undefined ? fields.last_sync_error : current.last_sync_error,
    };
    this.db
      .prepare(
        'UPDATE sync_checkpoint SET last_synced_log_index = ?, last_synced_term = ?, last_sync_at = ?, sync_retry_count = ?, last_sync_error = ? WHERE id = 1'
      )
      .run(
        next.last_synced_log_index,
        next.last_synced_term,
        next.last_sync_at,
        next.sync_retry_count,
        next.last_sync_error
      );
  }

  public getRaftState(): {
    current_term: number;
    voted_for: string | null;
    commit_index: number;
    last_applied: number;
    last_backup_at: string | null;
  } {
    const row = this.db
      .prepare('SELECT current_term, voted_for, commit_index, last_applied, last_backup_at FROM raft_state WHERE id = 1')
      .get() as {
      current_term: number;
      voted_for: string | null;
      commit_index: number;
      last_applied: number;
      last_backup_at: string | null;
    };
    return row;
  }

  public updateRaftState(fields: {
    current_term?: number;
    voted_for?: string | null;
    commit_index?: number;
    last_applied?: number;
    last_backup_at?: string | null;
  }): void {
    const current = this.getRaftState();
    const next = {
      current_term: fields.current_term ?? current.current_term,
      voted_for: fields.voted_for !== undefined ? fields.voted_for : current.voted_for,
      commit_index: fields.commit_index ?? current.commit_index,
      last_applied: fields.last_applied ?? current.last_applied,
      last_backup_at: fields.last_backup_at !== undefined ? fields.last_backup_at : current.last_backup_at,
    };
    this.db
      .prepare(
        'UPDATE raft_state SET current_term = ?, voted_for = ?, commit_index = ?, last_applied = ?, last_backup_at = ? WHERE id = 1'
      )
      .run(next.current_term, next.voted_for, next.commit_index, next.last_applied, next.last_backup_at);
  }

  public getLastLogIndexAndTerm(): { log_index: number; term: number } {
    const row = this.db
      .prepare('SELECT log_index, term FROM raft_log ORDER BY log_index DESC LIMIT 1')
      .get() as { log_index: number; term: number } | undefined;
    return row ?? { log_index: 0, term: 0 };
  }

  public getLogByIdempotencyKey(key: string): RaftLogEntry | undefined {
    return this.db
      .prepare('SELECT * FROM raft_log WHERE idempotency_key = ?')
      .get(key) as RaftLogEntry | undefined;
  }

  public getLogEntry(logIndex: number): RaftLogEntry | undefined {
    return this.db
      .prepare('SELECT * FROM raft_log WHERE log_index = ?')
      .get(logIndex) as RaftLogEntry | undefined;
  }

  public getLogEntriesAfter(afterIndex: number, limit = 200): RaftLogEntry[] {
    return this.db
      .prepare('SELECT * FROM raft_log WHERE log_index > ? ORDER BY log_index ASC LIMIT ?')
      .all(afterIndex, limit) as unknown as RaftLogEntry[];
  }

  public appendLogEntry(entry: RaftLogEntry): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO raft_log (log_index, term, record_id, operation, payload_json, idempotency_key, timestamp, committed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.log_index,
        entry.term,
        entry.record_id,
        entry.operation,
        entry.payload_json,
        entry.idempotency_key,
        entry.timestamp,
        entry.committed
      );
  }

  public truncateLogFrom(fromIndex: number): void {
    this.db.prepare('DELETE FROM raft_log WHERE log_index >= ? AND committed = 0').run(fromIndex);
  }

  public markCommittedUpTo(commitIndex: number): void {
    this.db.prepare('UPDATE raft_log SET committed = 1 WHERE log_index <= ? AND committed = 0').run(commitIndex);
    const state = this.getRaftState();
    if (commitIndex > state.commit_index) {
      this.updateRaftState({ commit_index: commitIndex });
    }
    this.applyCommittedEntries();
  }

  public applyCommittedEntries(): void {
    const state = this.getRaftState();
    const entries = this.db
      .prepare('SELECT * FROM raft_log WHERE log_index > ? AND log_index <= ? AND committed = 1 ORDER BY log_index ASC')
      .all(state.last_applied, state.commit_index) as unknown as RaftLogEntry[];

    for (const entry of entries) {
      const payload = JSON.parse(entry.payload_json) as MemoryRecord;
      const existing = this.getRecord(payload.record_id);
      if (existing) {
        // Never silently overwrite newer version with older version
        if (payload.version >= existing.version) {
          this.db
            .prepare(
              `UPDATE memory_records
               SET user_id = ?, session_id = ?, namespace = ?, content = ?, metadata_json = ?,
                   version = ?, deleted = ?, updated_at = ?, last_log_index = ?
               WHERE record_id = ?`
            )
            .run(
              payload.user_id,
              payload.session_id,
              payload.namespace,
              payload.content,
              JSON.stringify(payload.metadata ?? {}),
              payload.version,
              payload.deleted ? 1 : 0,
              payload.updated_at,
              entry.log_index,
              payload.record_id
            );
        }
      } else {
        this.db
          .prepare(
            `INSERT INTO memory_records
             (record_id, user_id, session_id, namespace, content, metadata_json, version, deleted, created_at, updated_at, last_log_index)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            payload.record_id,
            payload.user_id,
            payload.session_id,
            payload.namespace,
            payload.content,
            JSON.stringify(payload.metadata ?? {}),
            payload.version,
            payload.deleted ? 1 : 0,
            payload.created_at,
            payload.updated_at,
            entry.log_index
          );
      }
      this.updateRaftState({ last_applied: entry.log_index });
    }
  }

  public getRecord(recordId: string): MemoryRecord | undefined {
    const row = this.db
      .prepare('SELECT * FROM memory_records WHERE record_id = ?')
      .get(recordId) as Record<string, unknown> | undefined;
    return row ? this.mapRowToRecord(row) : undefined;
  }

  public readRecords(params: {
    user_id?: string;
    session_id?: string;
    namespace?: string;
    include_deleted?: boolean;
    limit?: number;
    offset?: number;
  }): { records: MemoryRecord[]; total: number } {
    const conditions: string[] = [];
    const args: (string | number)[] = [];

    if (!params.include_deleted) {
      conditions.push('deleted = 0');
    }
    if (params.user_id) {
      conditions.push('user_id = ?');
      args.push(params.user_id);
    }
    if (params.session_id) {
      conditions.push('session_id = ?');
      args.push(params.session_id);
    }
    if (params.namespace) {
      conditions.push('namespace = ?');
      args.push(params.namespace);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM memory_records ${where}`)
      .get(...args) as { cnt: number };

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 500);
    const offset = Math.max(params.offset ?? 0, 0);

    const rows = this.db
      .prepare(`SELECT * FROM memory_records ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset) as Record<string, unknown>[];

    return {
      records: rows.map((r) => this.mapRowToRecord(r)),
      total: countRow.cnt,
    };
  }

  public searchRecords(params: {
    query: string;
    user_id?: string;
    session_id?: string;
    limit?: number;
    offset?: number;
  }): { records: MemoryRecord[]; total: number } {
    const conditions: string[] = ['deleted = 0', '(content LIKE ? OR metadata_json LIKE ?)'];
    const like = `%${params.query}%`;
    const args: (string | number)[] = [like, like];

    if (params.user_id) {
      conditions.push('user_id = ?');
      args.push(params.user_id);
    }
    if (params.session_id) {
      conditions.push('session_id = ?');
      args.push(params.session_id);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM memory_records ${where}`)
      .get(...args) as { cnt: number };

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 500);
    const offset = Math.max(params.offset ?? 0, 0);

    const rows = this.db
      .prepare(`SELECT * FROM memory_records ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset) as Record<string, unknown>[];

    return {
      records: rows.map((r) => this.mapRowToRecord(r)),
      total: countRow.cnt,
    };
  }

  public getHistory(recordId: string): RaftLogEntry[] {
    return this.db
      .prepare('SELECT * FROM raft_log WHERE record_id = ? ORDER BY log_index ASC')
      .all(recordId) as unknown as RaftLogEntry[];
  }

  public getTotalRecordsCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM memory_records WHERE deleted = 0').get() as { cnt: number };
    return row.cnt;
  }

  public getStorageBytes(): number {
    if (this.dbPath === ':memory:') return 0;
    try {
      return fs.statSync(this.dbPath).size;
    } catch {
      return 0;
    }
  }

  public recordFailoverEvent(eventType: string, details: string): void {
    this.db
      .prepare('INSERT INTO failover_events (timestamp, event_type, details) VALUES (?, ?, ?)')
      .run(new Date().toISOString(), eventType, details);
  }

  public getRecentFailoverEvents(limit = 20): FailoverEvent[] {
    return this.db
      .prepare('SELECT * FROM failover_events ORDER BY id DESC LIMIT ?')
      .all(limit) as unknown as FailoverEvent[];
  }

  public close(): void {
    this.db.close();
  }

  private mapRowToRecord(row: Record<string, unknown>): MemoryRecord {
    return {
      record_id: String(row.record_id),
      user_id: String(row.user_id),
      session_id: String(row.session_id),
      namespace: String(row.namespace),
      content: String(row.content),
      metadata: JSON.parse(String(row.metadata_json || '{}')),
      version: Number(row.version),
      deleted: Boolean(row.deleted),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      last_log_index: Number(row.last_log_index),
    };
  }
}
