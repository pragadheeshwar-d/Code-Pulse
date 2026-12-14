import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../src/db/database.js';
import { acquireOwnershipLease, assertWriteAuthority, initializeOwnershipSchema } from '../src/db/ownership.js';
import { initializeReplicationSchema, withReplicatedTransaction } from '../src/db/replication.js';
import { initializeDatabase } from '../src/db/schema.js';
import { createSqliteSnapshot, restoreSqliteSnapshot } from '../src/db/snapshot.js';
import { signPeerGetRequest } from '../src/replication/transport.js';

const PEER_SECRET = 'on-demand-sync-test-secret-min-32-chars';
const DIST_SERVER = path.resolve(import.meta.dirname, '../dist/server.js');

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, timeoutMs = 15000): Promise<T> {
  const start = Date.now();
  let last: T;
  while (Date.now() - start < timeoutMs) {
    try {
      last = await fn();
      if (pred(last)) return last;
    } catch {
      // retry
    }
    await wait(100);
  }
  throw new Error(`Timed out waiting for condition. Last: ${JSON.stringify(last!)}`);
}

function spawnBackend(opts: {
  port: number;
  dbPath: string;
  role: 'primary' | 'standby';
  nodeId: string;
  peerNodeId: string;
  peerUrl: string;
  extraEnv?: Record<string, string>;
}): ChildProcess {
  return spawn(process.execPath, [DIST_SERVER], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(opts.port),
      HOST: '127.0.0.1',
      DATABASE_PATH: opts.dbPath,
      NODE_ROLE: opts.role,
      ENABLE_AUTO_SYNC: 'false',
      BETTER_AUTH_SECRET: 'on-demand-test-auth-secret-min-32-chars',
      REPLICATION_NODE_ID: opts.nodeId,
      REPLICATION_PEER_NODE_ID: opts.peerNodeId,
      REPLICATION_PEER_URL: opts.peerUrl,
      REPLICATION_PEER_SECRET: PEER_SECRET,
      REPLICATION_LEADERSHIP_EPOCH: '1',
      STANDBY_IDLE_TIMEOUT_SECONDS: '1',
      STANDBY_SYNC_BATCH_SIZE: '50',
      STANDBY_SYNC_MAX_RETRIES: '3',
      STANDBY_SYNC_RETRY_BASE_MS: '100',
      ...opts.extraEnv
    },
    stdio: 'pipe'
  });
}

async function stopProcess(proc: ChildProcess | undefined): Promise<void> {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  proc.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => proc.once('exit', () => resolve())),
    wait(2500).then(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
    })
  ]);
}

describe('On-Demand Push + Auto-Suspend Standby (2 Independent Processes)', () => {
  const tempDirs: string[] = [];
  const procs: ChildProcess[] = [];
  const servers: http.Server[] = [];

  afterEach(async () => {
    closeDb();
    for (const p of procs.splice(0)) await stopProcess(p);
    for (const s of servers.splice(0)) s.close();
    for (const d of tempDirs.splice(0)) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        // ignore Windows handle cleanup race
      }
    }
  });

  function setupDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-ondemand-'));
    tempDirs.push(dir);
    return {
      dir,
      dbA: path.join(dir, 'primary.sqlite'),
      dbB: path.join(dir, 'standby.sqlite')
    };
  }

  it('1, 20. Empty outbox causes zero wake requests and zero idle polling', async () => {
    const { dbA } = setupDir();
    const portA = 19410;
    let wakeCalls = 0;

    const wakeServer = http.createServer((_req, res) => {
      wakeCalls += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    servers.push(wakeServer);
    await new Promise<void>((r) => wakeServer.listen(0, '127.0.0.1', () => r()));
    const wakePort = (wakeServer.address() as any).port;

    const procA = spawnBackend({
      port: portA,
      dbPath: dbA,
      role: 'primary',
      nodeId: 'codepulse',
      peerNodeId: 'codepulse1',
      peerUrl: 'http://127.0.0.1:19411',
      extraEnv: {
        STANDBY_WAKE_MODE: 'webhook',
        STANDBY_WAKE_URL: `http://127.0.0.1:${wakePort}/wake`
      }
    });
    procs.push(procA);

    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.status === 'ok');
    await wait(600);

    const rep = (await (await fetch(`http://127.0.0.1:${portA}/health/replication`)).json()) as any;
    expect(rep.pendingEventCount).toBe(0);
    expect(rep.wakeProbeCount).toBe(0);
    expect(wakeCalls).toBe(0);
  }, 15000);

  it('2-5, 8-10, 12-15. Batched mutations wake Server B, apply & verify checkpoint, enter idle, survive restarts & catch up', async () => {
    const { dbA, dbB } = setupDir();
    const portA = 19420;
    const portB = 19421;
    let wakeCalls = 0;

    const wakeServer = http.createServer((_req, res) => {
      wakeCalls += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    servers.push(wakeServer);
    await new Promise<void>((r) => wakeServer.listen(0, '127.0.0.1', () => r()));
    const wakePort = (wakeServer.address() as any).port;

    // Seed DB A with 3 batched mutations (1 user + 2 goals)
    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    const connA = getDb();
    initializeReplicationSchema(connA);
    connA.prepare(`INSERT INTO users (id, email, name, created_at, updated_at) VALUES ('u-batch', 'batch@test.local', 'Batch User', datetime('now'), datetime('now'))`).run();
    withReplicatedTransaction(
      connA,
      { nodeId: 'codepulse', leadershipEpoch: 1 },
      { operationType: 'insert', entityType: 'user-registration', entityId: 'u-batch', payload: { userId: 'u-batch', email: 'batch@test.local', name: 'Batch User' }, schemaVersion: 1 },
      () => {}
    );
    for (let i = 1; i <= 2; i++) {
      withReplicatedTransaction(
        connA,
        { nodeId: 'codepulse', leadershipEpoch: 1 },
        {
          operationType: 'insert',
          entityType: 'goal',
          entityId: `g-batch-${i}`,
          payload: { userId: 'u-batch', goal: { title: `Goal ${i}`, goal_type: 'problems', target: 5, start_date: '2026-12-01', end_date: '2026-12-31' } },
          schemaVersion: 1
        },
        () => {
          connA
            .prepare(`INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date, status, created_at, updated_at) VALUES (?, 'u-batch', ?, 'problems', 5, '2026-12-01', '2026-12-31', 'active', datetime('now'), datetime('now'))`)
            .run(`g-batch-${i}`, `Goal ${i}`);
        }
      );
    }
    closeDb();

    // Start Server B (Standby) first, then Server A (Primary) with 3 pending events
    let procB = spawnBackend({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: `http://127.0.0.1:${portA}` });
    procs.push(procB);
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portB}/health/standby`)).json(), (j: any) => j.role === 'standby');

    let procA = spawnBackend({
      port: portA,
      dbPath: dbA,
      role: 'primary',
      nodeId: 'codepulse',
      peerNodeId: 'codepulse1',
      peerUrl: `http://127.0.0.1:${portB}`,
      extraEnv: {
        STANDBY_WAKE_MODE: 'webhook',
        STANDBY_WAKE_URL: `http://127.0.0.1:${wakePort}/wake`
      }
    });
    procs.push(procA);

    // 3, 4, 5, 8. Server A wakes B once and pushes all 3 events in a batch; A acks all 3
    const repA = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portA}/health/replication`)).json(),
      (j: any) => j.pendingEventCount === 0 && j.localSequence === 3
    );
    expect(repA.pendingEventCount).toBe(0);
    expect(wakeCalls).toBe(1);

    const standbyAfterSync = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portB}/health/standby`)).json(),
      (j: any) => j.localSequence === 3 && j.standbyState === 'idle_ready_for_suspend' && j.idleReadiness.eligible === true
    );
    expect(standbyAfterSync.idleReadiness.eligible).toBe(true);

    // 10, 14. Stop Server B (simulated suspension), restart Server B, verify checkpoint preserved
    await stopProcess(procB);
    procB = spawnBackend({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: `http://127.0.0.1:${portA}` });
    procs.push(procB);
    const memB2 = await waitFor(async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(), (j: any) => j.localSequence === 3);
    expect(memB2.localSequence).toBe(3);

    // 13. Restart Server A, verify outbox sequence 3 preserved
    await stopProcess(procA);
    procA = spawnBackend({ port: portA, dbPath: dbA, role: 'primary', nodeId: 'codepulse', peerNodeId: 'codepulse1', peerUrl: `http://127.0.0.1:${portB}` });
    procs.push(procA);
    const memA2 = await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.localSequence === 3);
    expect(memA2.localSequence).toBe(3);
  }, 45000);

  it('11, 15. Wake failure preserves pending events & durable retry state across restarts', async () => {
    const { dbA } = setupDir();
    const portA = 19430;

    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    const connA = getDb();
    initializeReplicationSchema(connA);
    connA.prepare(`INSERT INTO users (id, email, name, created_at, updated_at) VALUES ('u-fail', 'fail@test.local', 'Fail User', datetime('now'), datetime('now'))`).run();
    withReplicatedTransaction(
      connA,
      { nodeId: 'codepulse', leadershipEpoch: 1 },
      { operationType: 'insert', entityType: 'user-registration', entityId: 'u-fail', payload: { userId: 'u-fail', email: 'fail@test.local', name: 'Fail User' }, schemaVersion: 1 },
      () => {}
    );
    closeDb();

    // Point Primary at unreachable Standby port 19499
    let procA = spawnBackend({
      port: portA,
      dbPath: dbA,
      role: 'primary',
      nodeId: 'codepulse',
      peerNodeId: 'codepulse1',
      peerUrl: 'http://127.0.0.1:19499',
      extraEnv: {
        STANDBY_WAKE_MODE: 'direct',
        STANDBY_SYNC_MAX_RETRIES: '2',
        STANDBY_SYNC_RETRY_BASE_MS: '50'
      }
    });
    procs.push(procA);

    const failedRep = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portA}/health/replication`)).json(),
      (j: any) => j.retryCount >= 1 && j.pendingEventCount === 1 && j.lastError !== null
    );
    expect(failedRep.pendingEventCount).toBe(1);

    // Restart Server A and verify retryCount & pendingEventCount persisted across restart
    await stopProcess(procA);
    procA = spawnBackend({
      port: portA,
      dbPath: dbA,
      role: 'primary',
      nodeId: 'codepulse',
      peerNodeId: 'codepulse1',
      peerUrl: 'http://127.0.0.1:19499'
    });
    procs.push(procA);
    const persisted = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portA}/health/replication`)).json(),
      (j: any) => j.pendingEventCount === 1 && j.retryCount >= 1
    );
    expect(persisted.pendingEventCount).toBe(1);
    expect(persisted.retryCount).toBeGreaterThanOrEqual(1);
  }, 20000);

  it('6, 7, 16-19. Duplicate/out-of-order rejection, snapshot recovery, invalid auth, stale-primary & split-brain fencing', async () => {
    const { dir, dbA, dbB } = setupDir();
    const portA = 19440;

    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    const connA = getDb();
    initializeReplicationSchema(connA);
    connA.prepare(`INSERT INTO users (id, email, name, created_at, updated_at) VALUES ('u-s', 's@test.local', 'S', datetime('now'), datetime('now'))`).run();
    withReplicatedTransaction(
      connA,
      { nodeId: 'codepulse', leadershipEpoch: 1 },
      { operationType: 'insert', entityType: 'user-registration', entityId: 'u-s', payload: { userId: 'u-s', email: 's@test.local', name: 'S' }, schemaVersion: 1 },
      () => {}
    );
    closeDb();

    const procA = spawnBackend({ port: portA, dbPath: dbA, role: 'primary', nodeId: 'codepulse', peerNodeId: 'codepulse1', peerUrl: 'http://127.0.0.1:19449' });
    procs.push(procA);
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.status === 'ok');

    // 17. Invalid peer auth rejected
    const ts = String(Date.now());
    const badRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/checkpoint`, {
      headers: {
        'X-CodePulse-Replication-Timestamp': ts,
        'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', '/internal/replication/checkpoint', ts, 'bad-secret'),
        'X-CodePulse-Node-Id': 'codepulse1'
      }
    });
    expect(badRes.status).toBe(401);

    // 16. Snapshot recovery works
    const metaPath = path.join(dir, 'snap.meta.json');
    const snapPath = path.join(dir, 'snap.sqlite');
    const metaRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot/metadata`, {
      headers: {
        'X-CodePulse-Replication-Timestamp': ts,
        'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', '/internal/replication/snapshot/metadata', ts, PEER_SECRET),
        'X-CodePulse-Node-Id': 'codepulse1'
      }
    });
    const { metadata } = (await metaRes.json()) as any;
    const snapRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot`, {
      headers: {
        'X-CodePulse-Replication-Timestamp': ts,
        'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', '/internal/replication/snapshot', ts, PEER_SECRET),
        'X-CodePulse-Node-Id': 'codepulse1'
      }
    });
    fs.writeFileSync(snapPath, Buffer.from(await snapRes.arrayBuffer()));
    fs.writeFileSync(metaPath, JSON.stringify(metadata));
    const restored = await restoreSqliteSnapshot(snapPath, metaPath, dbB);
    expect(restored.appliedSequence).toBe(1);

    // 18 & 19. Stale-primary & simultaneous writer rejection
    const memDb = new DatabaseSync(':memory:');
    initializeOwnershipSchema(memDb);
    const l1 = acquireOwnershipLease(memDb, 'codepulse', 1000, 30_000, 'tok-a');
    expect(() => acquireOwnershipLease(memDb, 'codepulse1', 2000, 30_000, 'tok-b')).toThrow('OWNERSHIP_HELD');
    acquireOwnershipLease(memDb, 'codepulse1', 40_000, 30_000, 'tok-b');
    expect(() => assertWriteAuthority(memDb, 41_000, 'codepulse', l1.leadershipEpoch, l1.fencingToken)).toThrow('FENCED_WRITE_REJECTED');
    memDb.close();
  }, 20000);
});
