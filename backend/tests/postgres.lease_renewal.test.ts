import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import {
  acquirePostgresOwnership,
  renewPostgresOwnership,
  transferPostgresOwnership,
  withPostgresFencedTransaction
} from '../src/db/postgres-fencing.js';

describe('PostgreSQL Renewable Ownership Lease Suite', () => {
  let pg: EmbeddedPostgres;
  let dataDir: string;
  let databaseUrl: string;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-pg-lease-'));
    const port = 15800 + Math.floor(Math.random() * 200);
    pg = new EmbeddedPostgres({
      databaseDir: path.join(dataDir, 'pgdata'),
      user: 'postgres',
      password: 'pg_lease_password',
      port,
      persistent: false
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('codepulse_lease_test');
    databaseUrl = `postgres://postgres:pg_lease_password@127.0.0.1:${port}/codepulse_lease_test`;
    postgresAdapter.connect(databaseUrl);
    await postgresAdapter.runMigrations();
  }, 60_000);

  afterAll(async () => {
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    process.env = { ...origEnv };
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }, 30_000);

  it('renews before expiry, rejects after expiry, rejects after transfer, and fails closed on disconnect', async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      // 1. Acquire 60s lease and renew before expiry
      const l1 = await acquirePostgresOwnership(pool, 'codepulse', 60_000, 'tok-renew-1');
      expect(l1.leadershipEpoch).toBe(1);
      const renewed = await renewPostgresOwnership(pool, 'codepulse', 1, 'tok-renew-1', 60_000);
      expect(renewed.leadershipEpoch).toBe(1);

      // 2. Concurrent transfer to codepulse1 (Epoch 2) -> stale renewal & stale write rejected
      const l2 = await transferPostgresOwnership(pool, 'codepulse', 'codepulse1', 1, 60_000, 'tok-renew-2');
      expect(l2.leadershipEpoch).toBe(2);

      await expect(renewPostgresOwnership(pool, 'codepulse', 1, 'tok-renew-1', 60_000)).rejects.toThrow(
        'FENCED_WRITE_REJECTED'
      );
      await expect(
        withPostgresFencedTransaction(
          pool,
          { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-renew-1' },
          { operationType: 'insert', entityType: 'goal', entityId: 'g-stale', payload: {}, schemaVersion: 1 },
          async () => {}
        )
      ).rejects.toThrow('FENCED_WRITE_REJECTED');

      // 3. Short-lived lease expires -> renewal cannot resurrect expired ownership
      const shortLease = await transferPostgresOwnership(pool, 'codepulse1', 'codepulse', 2, 120, 'tok-short-3');
      expect(shortLease.leadershipEpoch).toBe(3);
      await new Promise((r) => setTimeout(r, 200));
      await expect(renewPostgresOwnership(pool, 'codepulse', 3, 'tok-short-3', 60_000)).rejects.toThrow(
        'FENCED_WRITE_REJECTED'
      );

      // 4. PostgreSQL disconnection fails closed
      const deadPool = new Pool({ connectionString: 'postgres://postgres:bad@127.0.0.1:1/none', connectionTimeoutMillis: 500 });
      await expect(renewPostgresOwnership(deadPool, 'codepulse', 3, 'tok-short-3', 60_000)).rejects.toThrow();
      await deadPool.end();
    } finally {
      await pool.end();
    }
  }, 30_000);
});
