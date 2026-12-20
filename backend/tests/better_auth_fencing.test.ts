import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSTGRES_MIGRATIONS } from '../src/db/postgres-schema.js';
import {
  acquirePostgresOwnership,
  transferPostgresOwnership,
  createFencedAuthPool,
  setPrimaryWriteEnabled,
  startOwnershipRenewalWorker,
  withActiveOperation,
  recordApplicationActivity
} from '../src/db/postgres-fencing.js';

describe('Better Auth Transaction-Level Fencing & Idle-Aware Renewal', () => {
  let pg: EmbeddedPostgres;
  let pool: Pool;
  let dataDir: string;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-auth-fence-'));
    const port = 15890 + Math.floor(Math.random() * 500);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port,
      persistent: false
    });
    await pg.initialise();
    await pg.start();
    pool = new Pool({
      connectionString: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
      max: 5
    });
    for (const m of POSTGRES_MIGRATIONS) {
      await pool.query(m.sql);
    }
  }, 60_000);

  afterAll(async () => {
    process.env = { ...origEnv };
    if (pool) await pool.end().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir && fs.existsSync(dataDir)) {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  beforeEach(async () => {
    process.env = { ...origEnv };
    setPrimaryWriteEnabled(true);
    await pool.query('DELETE FROM "session"');
    await pool.query('DELETE FROM "user"');
    await pool.query(`
      UPDATE ownership_state
      SET holder_node_id = NULL, leadership_epoch = 0, fencing_token_hash = NULL,
          ownership_status = 'unclaimed', lease_expires_at = NULL
      WHERE id = 1
    `);
  });

  it('rejects stale-primary and standby Better Auth mutations at the PostgreSQL FOR UPDATE boundary', async () => {
    const tokenA = 'token-server-a-secret';
    const leaseA = await acquirePostgresOwnership(pool, 'codepulse', 60_000, tokenA);

    process.env.NODE_ROLE = 'primary';
    process.env.NODE_ID = 'codepulse';
    process.env.REPLICATION_NODE_ID = 'codepulse';
    process.env.REPLICATION_LEADERSHIP_EPOCH = String(leaseA.leadershipEpoch);
    process.env.REPLICATION_FENCING_TOKEN = tokenA;

    const fencedPool = createFencedAuthPool(pool);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();

    // Server A creates user & session while holding valid Epoch 1
    await fencedPool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, TRUE, $4, $5)`,
      ['u_1', 'Alice', 'alice@example.com', now, now]
    );
    await fencedPool.query(
      `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      ['s_1', expiresAt, 'sess_tok_1', now, now, 'u_1']
    );

    // Ownership transfers to Server B (Epoch 2)
    const tokenB = 'token-server-b-secret';
    await transferPostgresOwnership(pool, 'codepulse', 'codepulse1', leaseA.leadershipEpoch, 60_000, tokenB);

    // Server A still has old Epoch 1 env vars and attempts a Better Auth session insert -> MUST FAIL
    await expect(
      fencedPool.query(
        `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        ['s_stale', expiresAt, 'sess_tok_stale', now, now, 'u_1']
      )
    ).rejects.toThrow(/FENCED_WRITE_REJECTED/);

    // Verify zero stale rows committed
    const check = await pool.query('SELECT id FROM "session" WHERE id = $1', ['s_stale']);
    expect(check.rowCount).toBe(0);

    // Verify standby rejection even with connect()
    process.env.NODE_ROLE = 'standby';
    const client = await fencedPool.connect();
    try {
      await expect(
        client.query(
          `INSERT INTO "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
           VALUES ($1, $2, $3, $4, $5, $6)`,
          ['s_standby', expiresAt, 'sess_tok_standby', now, now, 'u_1']
        )
      ).rejects.toThrow(/STANDBY_READ_ONLY/);
    } finally {
      client.release();
    }

    // Verify reads still work cleanly after rejected transaction (no pool context leakage)
    const users = await fencedPool.query('SELECT id FROM "user" WHERE id = $1', ['u_1']);
    expect(users.rowCount).toBe(1);
  });

  it('pauses ownership renewal when idle and resumes on active operation', async () => {
    const tokenA = 'token-idle-test';
    const leaseA = await acquirePostgresOwnership(pool, 'codepulse', 60_000, tokenA);
    recordApplicationActivity();

    const worker = startOwnershipRenewalWorker({
      pool,
      nodeId: 'codepulse',
      epoch: leaseA.leadershipEpoch,
      fencingToken: tokenA,
      ttlMs: 60_000,
      intervalMs: 40,
      jitterMs: 0,
      idleSuspendMs: 80
    });

    try {
      // Wait long enough for idleSuspendMs (80ms) + renewal tick (40ms)
      await new Promise((r) => setTimeout(r, 180));
      expect(worker.isIdlePaused()).toBe(true);

      // Trigger an active operation -> clears idle pause
      await withActiveOperation(async () => {
        await new Promise((r) => setTimeout(r, 90));
      });
      expect(worker.isIdlePaused()).toBe(false);
    } finally {
      worker.stop();
    }
  });
});
