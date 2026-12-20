import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import {
  acquirePostgresOwnership,
  transferPostgresOwnership,
  withPostgresFencedTransaction
} from '../src/db/postgres-fencing.js';

describe('Distributed PostgreSQL Ownership, Fencing & Concurrency Suite', () => {
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';
  let poolA: Pool;
  let poolB: Pool;
  let poolC: Pool;

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'codepulse-pg-dist-'));
    const port = 15740 + Math.floor(Math.random() * 100);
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
    poolC = new Pool({ connectionString, max: 3 });
  }, 60_000);

  afterAll(async () => {
    await poolA?.end().catch(() => {});
    await poolB?.end().catch(() => {});
    await poolC?.end().catch(() => {});
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir) {
      try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('proves single-writer fencing, concurrent acquisition safety, epoch transfer, and expired lease rejection', async () => {
    const results = await Promise.allSettled([
      acquirePostgresOwnership(poolA, 'node-a', 30_000),
      acquirePostgresOwnership(poolB, 'node-b', 30_000),
      acquirePostgresOwnership(poolC, 'node-c', 30_000)
    ]);
    const winners = results.filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled');
    expect(winners.length).toBe(1);

    const winner = winners[0].value;
    const loserNode = winner.holderNodeId === 'node-a' ? 'node-b' : 'node-a';

    // Transfer ownership to loserNode
    const transferred = await transferPostgresOwnership(
      poolB,
      winner.holderNodeId,
      loserNode,
      winner.leadershipEpoch,
      30_000
    );
    expect(transferred.leadershipEpoch).toBe(winner.leadershipEpoch + 1);

    // Previous owner's fencing token is now rejected
    await expect(
      withPostgresFencedTransaction(
        poolA,
        { nodeId: winner.holderNodeId, leadershipEpoch: winner.leadershipEpoch, fencingToken: winner.fencingToken, schemaVersion: 1 },
        { operationType: 'insert', entityType: 'user', entityId: 'u_stale', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`INSERT INTO users (id, name, email) VALUES ('u_stale', 'Stale', 'stale@codepulse.dev')`);
        }
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');

    // Force lease expiration and verify expired lease is rejected
    await poolB.query(`UPDATE ownership_state SET lease_expires_at = NOW() - INTERVAL '5 seconds' WHERE id = 1`);
    await expect(
      withPostgresFencedTransaction(
        poolB,
        { nodeId: transferred.holderNodeId, leadershipEpoch: transferred.leadershipEpoch, fencingToken: transferred.fencingToken, schemaVersion: 1 },
        { operationType: 'insert', entityType: 'user', entityId: 'u_expired', payload: {}, schemaVersion: 1 },
        async (client) => {
          await client.query(`INSERT INTO users (id, name, email) VALUES ('u_expired', 'Expired', 'exp@codepulse.dev')`);
        }
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');
  });
});
