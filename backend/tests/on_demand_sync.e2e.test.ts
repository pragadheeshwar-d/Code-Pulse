import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import {
  acquirePostgresOwnership,
  withPostgresFencedTransaction
} from '../src/db/postgres-fencing.js';

describe('PostgreSQL Transactional Outbox & Duplicate/Stale Rejection Suite', () => {
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'codepulse-pg-outbox-'));
    const port = 15620 + Math.floor(Math.random() * 100);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port,
      persistent: false
    });
    await pg.initialise();
    await pg.start();

    const connectionString = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
    process.env.DATABASE_URL = connectionString;
    postgresAdapter.connect(connectionString);
    await postgresAdapter.runMigrations();
  }, 60_000);

  afterAll(async () => {
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir) {
      try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('commits application mutation and outbox atomically, rolls back on error, and rejects stale fencing', async () => {
    const pool = postgresAdapter.getPool();
    const lease = await acquirePostgresOwnership(pool, 'node-outbox-a', 30_000);

    await withPostgresFencedTransaction(
      pool,
      { nodeId: 'node-outbox-a', leadershipEpoch: lease.leadershipEpoch, fencingToken: lease.fencingToken, schemaVersion: 1 },
      { operationType: 'insert', entityType: 'user', entityId: 'u_outbox_1', payload: { ok: true }, schemaVersion: 1 },
      async (client) => {
        await client.query(`INSERT INTO users (id, name, email) VALUES ('u_outbox_1', 'Outbox User', 'outbox@codepulse.dev')`);
      }
    );

    const outbox = await pool.query(`SELECT entity_id, sequence_number FROM replication_outbox WHERE entity_id = 'u_outbox_1'`);
    expect(outbox.rowCount).toBe(1);

    await expect(
      withPostgresFencedTransaction(
        pool,
        { nodeId: 'node-outbox-a', leadershipEpoch: lease.leadershipEpoch, fencingToken: lease.fencingToken, schemaVersion: 1 },
        { operationType: 'insert', entityType: 'user', entityId: 'u_outbox_fail', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`INSERT INTO users (id, name, email) VALUES ('u_outbox_fail', 'Fail', 'fail@codepulse.dev')`);
          throw new Error('forced_rollback');
        }
      )
    ).rejects.toThrow('forced_rollback');

    const failUser = await pool.query(`SELECT id FROM users WHERE id = 'u_outbox_fail'`);
    const failOutbox = await pool.query(`SELECT id FROM replication_outbox WHERE entity_id = 'u_outbox_fail'`);
    expect(failUser.rowCount).toBe(0);
    expect(failOutbox.rowCount).toBe(0);

    await expect(
      withPostgresFencedTransaction(
        pool,
        { nodeId: 'node-outbox-b', leadershipEpoch: lease.leadershipEpoch, fencingToken: 'stale-token', schemaVersion: 1 },
        { operationType: 'update', entityType: 'user', entityId: 'u_outbox_1', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE users SET name = 'Hijack' WHERE id = 'u_outbox_1'`);
        }
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');
  });
});
