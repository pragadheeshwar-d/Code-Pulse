import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../src/db/database.js';
import { acquireOwnershipLease } from '../src/db/ownership.js';
import {
  createOwnershipAuthorityApp,
  signAuthorityRequest,
  withFencedWriteTransaction
} from '../src/db/ownership-authority.js';
import { initializeReplicationSchema } from '../src/db/replication.js';
import { initializeDatabase } from '../src/db/schema.js';
import { restoreSqliteSnapshot } from '../src/db/snapshot.js';
import { signPeerGetRequest } from '../src/replication/transport.js';

const PEER_SECRET = 'dist-ownership-peer-secret-min-32-chars';
const AUTH_SECRET = 'dist-ownership-auth-secret-min-32-chars';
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

async function callAuthority(authorityUrl: string, endpoint: string, body: unknown) {
  const ts = String(Date.now());
  return fetch(`${authorityUrl}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CodePulse-Authority-Timestamp': ts,
      'X-CodePulse-Authority-Auth': signAuthorityRequest(body, ts, AUTH_SECRET)
    },
    body: JSON.stringify(body)
  });
}

function spawnServer(opts: {
  port: number;
  dbPath: string;
  role: 'primary' | 'standby';
  nodeId: string;
  peerNodeId: string;
  peerUrl: string;
  authorityUrl: string;
  epoch: number;
  fencingToken?: string;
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
      BETTER_AUTH_SECRET: 'dist-ownership-better-auth-min-32-chars',
      REPLICATION_NODE_ID: opts.nodeId,
      REPLICATION_PEER_NODE_ID: opts.peerNodeId,
      REPLICATION_PEER_URL: opts.peerUrl,
      REPLICATION_PEER_SECRET: PEER_SECRET,
      REPLICATION_LEADERSHIP_EPOCH: String(opts.epoch),
      ...(opts.fencingToken ? { REPLICATION_FENCING_TOKEN: opts.fencingToken } : {}),
      OWNERSHIP_AUTHORITY_URL: opts.authorityUrl,
      OWNERSHIP_AUTHORITY_SECRET: AUTH_SECRET,
      OWNERSHIP_AUTHORITY_TIMEOUT_MS: '1000',
      WRITE_AUTHORITY_REQUIRED: 'true'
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

describe('Distributed Ownership, Fencing & Partition Safety (3 Independent Processes/DBs)', () => {
  const tempDirs: string[] = [];
  const procs: ChildProcess[] = [];
  const authCloseables: Array<{ server: http.Server; close: () => void }> = [];

  afterEach(async () => {
    closeDb();
    for (const p of procs.splice(0)) await stopProcess(p);
    for (const a of authCloseables.splice(0)) {
      a.server.close();
      a.close();
    }
    for (const d of tempDirs.splice(0)) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        // ignore Windows cleanup race
      }
    }
  });

  function setupDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-dist-own-'));
    tempDirs.push(dir);
    return {
      dir,
      authDb: path.join(dir, 'authority.sqlite'),
      dbA: path.join(dir, 'server-a.sqlite'),
      dbB: path.join(dir, 'server-b.sqlite')
    };
  }

  it('proves single-writer fencing, stale-primary rejection, epoch-change fencing, partition/outage safety, and delayed recovery', async () => {
    const { dir, authDb, dbA, dbB } = setupDir();
    const portA = 19510;
    const portB = 19511;

    // 1. Start independent Ownership Authority (separate SQLite DB)
    let authInst = createOwnershipAuthorityApp(authDb, AUTH_SECRET);
    let authServer = authInst.app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => authServer.once('listening', () => r()));
    authCloseables.push({ server: authServer, close: authInst.close });
    const authPort = (authServer.address() as any).port;
    const authorityUrl = `http://127.0.0.1:${authPort}`;

    // Acquire Epoch 1 for Server A (codepulse)
    const acqRes = await callAuthority(authorityUrl, '/authority/acquire', {
      nodeId: 'codepulse',
      ttlMs: 60_000,
      fencingToken: 'token-epoch-1'
    });
    expect(acqRes.status).toBe(200);
    const lease1 = (await acqRes.json()) as { leadershipEpoch: number; fencingToken: string };
    expect(lease1.leadershipEpoch).toBe(1);

    // Seed matching local ownership lease on DB A (for commit-boundary BEGIN IMMEDIATE check)
    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    acquireOwnershipLease(getDb(), 'codepulse', Date.now(), 60_000, 'token-epoch-1');
    closeDb();

    // Start Server A (Primary) and Server B (Standby)
    let procA = spawnServer({
      port: portA,
      dbPath: dbA,
      role: 'primary',
      nodeId: 'codepulse',
      peerNodeId: 'codepulse1',
      peerUrl: `http://127.0.0.1:${portB}`,
      authorityUrl,
      epoch: 1,
      fencingToken: 'token-epoch-1'
    });
    let procB = spawnServer({
      port: portB,
      dbPath: dbB,
      role: 'standby',
      nodeId: 'codepulse1',
      peerNodeId: 'codepulse',
      peerUrl: `http://127.0.0.1:${portA}`,
      authorityUrl,
      epoch: 1
    });
    procs.push(procA, procB);

    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.status === 'ok');
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(), (j: any) => j.status === 'ok');

    // Normal operation: Server A accepts write, Server B rejects write
    const regRes = await fetch(`http://127.0.0.1:${portA}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', email: 'alice@test.local', password: 'Password123!' })
    });
    expect(regRes.status).toBe(201);

    const standbyWrite = await fetch(`http://127.0.0.1:${portB}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bob', email: 'bob@test.local', password: 'Password123!' })
    });
    expect(standbyWrite.status).toBe(503);

    // Delayed standby recovery: wait for Server B to apply seq 1
    const memB = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(),
      (j: any) => j.localSequence >= 1 && j.replicationLag === 0
    );
    expect(memB.localSequence).toBe(1);

    // Ownership epoch change during active operations: transfer ownership to codepulse1 (Epoch 2)
    const xferRes = await callAuthority(authorityUrl, '/authority/transfer', {
      fromNodeId: 'codepulse',
      toNodeId: 'codepulse1',
      expectedEpoch: 1,
      ttlMs: 60_000,
      fencingToken: 'token-epoch-2'
    });
    expect(xferRes.status).toBe(200);
    const lease2 = (await xferRes.json()) as { leadershipEpoch: number };
    expect(lease2.leadershipEpoch).toBe(2);

    // Stale primary (Server A still holding Epoch 1) MUST reject writes with 503 FENCED_WRITE_REJECTED
    const staleWrite = await fetch(`http://127.0.0.1:${portA}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Stale', email: 'stale@test.local', password: 'Password123!' })
    });
    expect(staleWrite.status).toBe(503);
    const staleJson = (await staleWrite.json()) as { code: string };
    expect(staleJson.code).toBe('FENCED_WRITE_REJECTED');

    // Commit-boundary fencing check via withFencedWriteTransaction with stale epoch 1
    process.env.OWNERSHIP_AUTHORITY_URL = authorityUrl;
    process.env.OWNERSHIP_AUTHORITY_SECRET = AUTH_SECRET;
    const localDb = new DatabaseSync(':memory:');
    initializeReplicationSchema(localDb);
    await expect(
      withFencedWriteTransaction(
        localDb,
        { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'token-epoch-1' },
        { operationType: 'insert', entityType: 'user-registration', entityId: 'u-stale', payload: { userId: 'u-stale' }, schemaVersion: 1 },
        () => {}
      )
    ).rejects.toThrow('FENCED_WRITE_REJECTED');
    localDb.close();

    // Snapshot restoration verification
    const ts = String(Date.now());
    const metaRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot/metadata`, {
      headers: {
        'X-CodePulse-Replication-Timestamp': ts,
        'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', '/internal/replication/snapshot/metadata', ts, PEER_SECRET),
        'X-CodePulse-Node-Id': 'codepulse1'
      }
    });
    expect(metaRes.status).toBe(200);
    const { metadata } = (await metaRes.json()) as any;
    const snapRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot`, {
      headers: {
        'X-CodePulse-Replication-Timestamp': ts,
        'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', '/internal/replication/snapshot', ts, PEER_SECRET),
        'X-CodePulse-Node-Id': 'codepulse1'
      }
    });
    const snapPath = path.join(dir, 'restore.sqlite');
    const metaPath = path.join(dir, 'restore.meta.json');
    fs.writeFileSync(snapPath, Buffer.from(await snapRes.arrayBuffer()));
    fs.writeFileSync(metaPath, JSON.stringify(metadata));
    const restored = await restoreSqliteSnapshot(snapPath, metaPath, path.join(dir, 'fresh-standby.sqlite'));
    expect(restored.appliedSequence).toBe(1);

    // Ownership Authority outage / Network partition: stop Authority -> BOTH Server A and Server B reject writes!
    authServer.close();
    authInst.close();
    authCloseables.length = 0;

    // Even if Server A had been restarted with epoch 2, without reachable Authority it MUST reject writes as uncertain
    const partitionedWriteA = await fetch(`http://127.0.0.1:${portA}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'PartA', email: 'parta@test.local', password: 'Password123!' })
    });
    expect(partitionedWriteA.status).toBe(503);
    expect(((await partitionedWriteA.json()) as any).code).toBe('WRITE_AUTHORITY_UNCERTAIN');

    const partitionedWriteB = await fetch(`http://127.0.0.1:${portB}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'PartB', email: 'partb@test.local', password: 'Password123!' })
    });
    expect(partitionedWriteB.status).toBe(503);

    // Authority restarts preserving Epoch 2 on disk
    authInst = createOwnershipAuthorityApp(authDb, AUTH_SECRET);
    authServer = authInst.app.listen(authPort, '127.0.0.1');
    authCloseables.push({ server: authServer, close: authInst.close });
    const statusAfterRestart = (await (await fetch(`${authorityUrl}/authority/status`)).json()) as any;
    expect(statusAfterRestart.leadershipEpoch).toBe(2);
    expect(statusAfterRestart.holderNodeId).toBe('codepulse1');
  }, 45000);
});
