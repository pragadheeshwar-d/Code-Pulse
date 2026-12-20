import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import {
  acquirePostgresOwnership,
  transferPostgresOwnership,
  withPostgresFencedTransaction
} from '../src/db/postgres-fencing.js';

describe('Two-Process Shared PostgreSQL Ownership & Fencing Suite', () => {
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';
  let poolA: Pool;
  let poolB: Pool;

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'codepulse-pg-2proc-'));
    const port = 15432 + Math.floor(Math.random() * 500);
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

    poolA = new Pool({ connectionString, max: 3 });
    poolB = new Pool({ connectionString, max: 3 });
  }, 60_000);

  afterAll(async () => {
    await poolA?.end().catch(() => {});
    await poolB?.end().catch(() => {});
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir) {
      try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('connects two independent pools to the same DB, enforces fencing, and shares state', async () => {
    // 1. Both identify the same database
    const dbA = await poolA.query('SELECT current_database() AS db');
    const dbB = await poolB.query('SELECT current_database() AS db');
    expect(dbA.rows[0].db).toBe(dbB.rows[0].db);

    // 2. Server A acquires ownership
    const leaseA = await acquirePostgresOwnership(poolA, 'server-a', 30_000);
    expect(leaseA.holderNodeId).toBe('server-a');
    expect(leaseA.leadershipEpoch).toBe(1);

    // 3. Server A writes a user record while holding ownership
    await withPostgresFencedTransaction(
      poolA,
      { nodeId: 'server-a', leadershipEpoch: leaseA.leadershipEpoch, fencingToken: leaseA.fencingToken, schemaVersion: 1 },
      { operationType: 'insert', entityType: 'user', entityId: 'u_shared_1', payload: { name: 'Shared User' }, schemaVersion: 1 },
      async (client) => {
        await client.query(
          `INSERT INTO users (id, name, email) VALUES ($1, $2, $3)`,
          ['u_shared_1', 'Shared User', 'shared@codepulse.dev']
        );
      }
    );

    // 4. Server B reads the record written by Server A
    const readB = await poolB.query(`SELECT id, name, email FROM users WHERE id = $1`, ['u_shared_1']);
    expect(readB.rows[0]).toEqual({ id: 'u_shared_1', name: 'Shared User', email: 'shared@codepulse.dev' });

    // 5. Server B cannot perform protected writes while Server A owns the lease
    await expect(
      withPostgresFencedTransaction(
        poolB,
        { nodeId: 'server-b', leadershipEpoch: leaseA.leadershipEpoch, fencingToken: 'wrong-token', schemaVersion: 1 },
        { operationType: 'update', entityType: 'user', entityId: 'u_shared_1', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE users SET name = 'Hijacked' WHERE id = $1`, ['u_shared_1']);
        }
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');

    // 6. Transfer ownership from A to B
    const leaseB = await transferPostgresOwnership(poolB, 'server-a', 'server-b', leaseA.leadershipEpoch, 30_000);
    expect(leaseB.holderNodeId).toBe('server-b');
    expect(leaseB.leadershipEpoch).toBe(2);

    // 7. Server A cannot write with its stale fencing token
    await expect(
      withPostgresFencedTransaction(
        poolA,
        { nodeId: 'server-a', leadershipEpoch: leaseA.leadershipEpoch, fencingToken: leaseA.fencingToken, schemaVersion: 1 },
        { operationType: 'update', entityType: 'user', entityId: 'u_shared_1', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`UPDATE users SET name = 'Stale A' WHERE id = $1`, ['u_shared_1']);
        }
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');

    // 8. Server B writes with new ownership and Server A reads it
    await withPostgresFencedTransaction(
      poolB,
      { nodeId: 'server-b', leadershipEpoch: leaseB.leadershipEpoch, fencingToken: leaseB.fencingToken, schemaVersion: 1 },
      { operationType: 'update', entityType: 'user', entityId: 'u_shared_1', payload: { name: 'Updated by B' }, schemaVersion: 1 },
      async (client) => {
        await client.query(`UPDATE users SET name = $1 WHERE id = $2`, ['Updated by B', 'u_shared_1']);
      }
    );

    const readA = await poolA.query(`SELECT name FROM users WHERE id = $1`, ['u_shared_1']);
    expect(readA.rows[0].name).toBe('Updated by B');
  });
});
