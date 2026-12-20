import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import { acquirePostgresOwnership } from '../src/db/postgres-fencing.js';

const DIST_SERVER = path.resolve(import.meta.dirname, '../dist/server.js');
const JWT_SECRET = 'two-server-pg-e2e-jwt-secret-min-32-chars-ok';

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHealth(url: string, timeoutMs = 15_000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await wait(150);
  }
  throw new Error(`Server at ${url} did not become healthy within ${timeoutMs}ms`);
}

function spawnBackend(env: Record<string, string>): ChildProcess {
  return spawn(process.execPath, [DIST_SERVER], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

describe('Two-Server Shared PostgreSQL Synchronization & Fencing (2 Independent Processes)', () => {
  let pg: EmbeddedPostgres | null = null;
  let dataDir = '';
  let connectionString = '';
  let procA: ChildProcess | null = null;
  let procB: ChildProcess | null = null;
  const portA = 19510;
  const portB = 19511;
  let token = '';

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'codepulse-2srv-pg-'));
    const pgPort = 15510 + Math.floor(Math.random() * 100);
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'postgres',
      port: pgPort,
      persistent: false
    });
    await pg.initialise();
    await pg.start();

    connectionString = `postgresql://postgres:postgres@127.0.0.1:${pgPort}/postgres`;
    process.env.DATABASE_URL = connectionString;
    postgresAdapter.connect(connectionString);
    await postgresAdapter.runMigrations();

    const lease = await acquirePostgresOwnership(postgresAdapter.getPool(), 'codepulse', 60_000);
    await postgresAdapter.query(
      `INSERT INTO users (id, name, email, username, is_public, status) VALUES ('u_2srv', 'TwoSrv User', '2srv@codepulse.dev', 'twosrv', 1, 'active')`
    );
    token = jwt.sign({ userId: 'u_2srv', email: '2srv@codepulse.dev' }, JWT_SECRET, { expiresIn: '1h' });

    const commonEnv = {
      DATABASE_URL: connectionString,
      DB_DIALECT: 'postgres',
      JWT_SECRET,
      BETTER_AUTH_SECRET: JWT_SECRET,
      ENABLE_AUTO_SYNC: 'false'
    };

    procA = spawnBackend({
      ...commonEnv,
      PORT: String(portA),
      HOST: '127.0.0.1',
      NODE_ROLE: 'primary',
      NODE_ID: 'codepulse',
      REPLICATION_NODE_ID: 'codepulse',
      REPLICATION_LEADERSHIP_EPOCH: String(lease.leadershipEpoch),
      REPLICATION_FENCING_TOKEN: lease.fencingToken
    });

    procB = spawnBackend({
      ...commonEnv,
      PORT: String(portB),
      HOST: '127.0.0.1',
      NODE_ROLE: 'standby',
      NODE_ID: 'codepulse1',
      REPLICATION_NODE_ID: 'codepulse1'
    });

    await Promise.all([
      waitForHealth(`http://127.0.0.1:${portA}`),
      waitForHealth(`http://127.0.0.1:${portB}`)
    ]);
  }, 60_000);

  afterAll(async () => {
    procA?.kill('SIGTERM');
    procB?.kill('SIGTERM');
    await wait(300);
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    if (dataDir) {
      try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('writes via primary Server A, reads shared state on standby Server B, and rejects standby writes', async () => {
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    };

    const createRes = await fetch(`http://127.0.0.1:${portA}/api/goals`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Shared PG Goal',
        goal_type: 'problems_solved',
        target: 50,
        start_date: '2026-01-01',
        end_date: '2026-12-31'
      })
    });
    expect([200, 201]).toContain(createRes.status);

    const readB = await fetch(`http://127.0.0.1:${portB}/api/goals`, { headers });
    expect(readB.status).toBe(200);
    const readJson = (await readB.json()) as any;
    expect(readJson.data.some((g: any) => g.title === 'Shared PG Goal')).toBe(true);

    const writeB = await fetch(`http://127.0.0.1:${portB}/api/goals`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Blocked Standby Goal',
        goal_type: 'problems_solved',
        target: 10,
        start_date: '2026-01-01',
        end_date: '2026-12-31'
      })
    });
    expect(writeB.status).toBe(503);
  });
});
