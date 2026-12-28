import { describe, it, expect, beforeEach, vi } from 'vitest';
import { initializeDatabase } from '../src/db/schema.js';
import { syncJobService } from '../src/services/syncJob.service.js';
import { SyncService } from '../src/services/sync.service.js';

describe('SyncJobService (Durable Background Sync)', () => {
  beforeEach(() => {
    process.env.VITEST = 'true';
    process.env.DATABASE_PATH = ':memory:';
    process.env.NODE_ROLE = 'primary';
    initializeDatabase();
  });

  it('enqueues a job immediately, deduplicates active jobs, and enforces per-user isolation', async () => {
    const spy = vi.spyOn(SyncService.prototype, 'syncPlatform').mockImplementation(async (_uid, platform) => {
      await new Promise((r) => setTimeout(r, 25));
      if (platform === 'geeksforgeeks') {
        return { success: false, error: 'GFG timeout' } as any;
      }
      return { success: true } as any;
    });

    const first = await syncJobService.enqueueSyncJob('user_1');
    expect(first.status).toBe('queued');
    expect(first.alreadyActive).toBe(false);

    const dup = await syncJobService.enqueueSyncJob('user_1');
    expect(dup.alreadyActive).toBe(true);
    expect(dup.jobId).toBe(first.jobId);

    // Other user cannot access user_1's job
    const forbidden = await syncJobService.getSyncJobStatus(first.jobId, 'user_2');
    expect(forbidden).toBeNull();

    // Wait for background worker to finish
    await new Promise((r) => setTimeout(r, 180));
    const done = await syncJobService.getSyncJobStatus(first.jobId, 'user_1');
    expect(done).not.toBeNull();
    expect(done!.status).toBe('partially_completed');
    expect(done!.platforms.leetcode).toBe('completed');
    expect(done!.platforms.geeksforgeeks).toBe('failed');
    expect(done!.platforms.atcoder).toBe('completed');
    expect(done!.platformErrors.geeksforgeeks).toBe('GFG timeout');

    spy.mockRestore();
  });

  it('deduplicates concurrent active sync job enqueues for the same user', async () => {
    const first = await syncJobService.enqueueSyncJob('user_concurrent_2');
    const second = await syncJobService.enqueueSyncJob('user_concurrent_2');
    expect(second.jobId).toBe(first.jobId);
    expect(second.alreadyActive).toBe(true);
  });

  it('replays sync_job events idempotently without overwriting newer authoritative state', async () => {
    const { createReplicationHandlers } = await import('../src/replication/handlers.js');
    const { getDb } = await import('../src/db/database.js');
    const handlers = createReplicationHandlers();
    const handler = handlers.get('sync_job');
    expect(handler).toBeDefined();

    const db = getDb();
    const event = {
      eventId: 'evt_sync_1',
      transactionId: 'tx_sync_1',
      sourceNodeId: 'codepulse',
      leadershipEpoch: 1,
      sequenceNumber: 1,
      operationType: 'insert' as const,
      entityType: 'sync_job',
      entityId: 'job_replay_1',
      payload: { jobId: 'job_replay_1', userId: 'user_1' },
      payloadChecksum: 'chk',
      schemaVersion: 1,
      committedAt: new Date().toISOString()
    };

    handler!(db, event);
    // Simulate newer authoritative state
    db.prepare(`UPDATE sync_jobs SET status = 'completed' WHERE id = 'job_replay_1'`).run();
    // Duplicate replay must not overwrite 'completed' back to 'queued'
    handler!(db, event);

    const row = db.prepare(`SELECT status FROM sync_jobs WHERE id = 'job_replay_1'`).get() as { status: string };
    expect(row.status).toBe('completed');
    const platCount = db.prepare(`SELECT count(*) AS cnt FROM sync_job_platforms WHERE job_id = 'job_replay_1'`).get() as { cnt: number };
    expect(platCount.cnt).toBe(3);
  });
});
