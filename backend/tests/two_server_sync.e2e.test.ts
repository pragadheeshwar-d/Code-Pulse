import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '../src/db/database.js';
import { acquireOwnershipLease, assertWriteAuthority, initializeOwnershipSchema } from '../src/db/ownership.js';
import { initializeReplicationSchema, withReplicatedTransaction } from '../src/db/replication.js';
import { signReplicationEvent, type ReplicationEnvelope } from '../src/db/replication-receiver.js';
import { createSqliteSnapshot, restoreSqliteSnapshot } from '../src/db/snapshot.js';
import { initializeDatabase } from '../src/db/schema.js';
import { requestMac, signPeerGetRequest } from '../src/replication/transport.js';

const PEER_SECRET = 'two-server-test-peer-secret-min-32-chars';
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
      // retry until timeout
    }
    await wait(120);
  }
  throw new Error(`Timed out waiting for condition. Last: ${JSON.stringify(last!)}`);
}

function signedGetHeaders(fullPath: string, nodeId: string, secret = PEER_SECRET): Record<string, string> {
  const ts = String(Date.now());
  return {
    'X-CodePulse-Replication-Timestamp': ts,
    'X-CodePulse-Replication-Auth': signPeerGetRequest('GET', fullPath, ts, secret),
    'X-CodePulse-Node-Id': nodeId
  };
}

function spawnBackendProcess(opts: {
  port: number;
  dbPath: string;
  role: 'primary' | 'standby';
  nodeId: string;
  peerNodeId: string;
  peerUrl: string;
  extraEnv?: Record<string, string>;
}): ChildProcess {
  const child = spawn(process.execPath, [DIST_SERVER], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(opts.port),
      HOST: '127.0.0.1',
      DATABASE_PATH: opts.dbPath,
      NODE_ROLE: opts.role,
      ENABLE_AUTO_SYNC: 'false',
      BETTER_AUTH_SECRET: 'two-server-test-auth-secret-min-32-chars',
      REPLICATION_NODE_ID: opts.nodeId,
      REPLICATION_PEER_NODE_ID: opts.peerNodeId,
      REPLICATION_PEER_URL: opts.peerUrl,
      REPLICATION_PEER_SECRET: PEER_SECRET,
      REPLICATION_SYNC_INTERVAL_MS: '150',
      REPLICATION_LEADERSHIP_EPOCH: '1',
      ...opts.extraEnv
    },
    stdio: 'pipe'
  });
  child.stderr?.on('data', (d) => {
    const text = String(d);
    if (text.includes('FatalError')) console.error(`[child:${opts.nodeId}]`, text);
  });
  return child;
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

describe('Two-Server Memory Synchronization & Failure Recovery (2 Independent Processes)', () => {
  const tempDirs: string[] = [];
  const procs: ChildProcess[] = [];

  afterEach(async () => {
    closeDb();
    for (const p of procs.splice(0)) await stopProcess(p);
    for (const d of tempDirs.splice(0)) {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  function setupTwoDbDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-2srv-'));
    tempDirs.push(dir);
    return {
      dir,
      dbA: path.join(dir, 'codepulse-primary.sqlite'),
      dbB: path.join(dir, 'codepulse1-standby.sqlite')
    };
  }

  it('1-5, 9, 13, 15, 16. Two-process live sync, restarts, offline catch-up, invalid auth, standby write rejection, and SIGKILL recovery', async () => {
    const { dbA, dbB } = setupTwoDbDir();
    const portA = 19310;
    const portB = 19311;

    // Pre-initialize DB A with a replicated mutation (user + goal)
    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    const connA = getDb();
    initializeReplicationSchema(connA);
    connA.prepare(`INSERT INTO users (id, email, name, created_at, updated_at) VALUES ('u1', 'u1@test.local', 'User One', datetime('now'), datetime('now'))`).run();
    withReplicatedTransaction(
      connA,
      { nodeId: 'codepulse', leadershipEpoch: 1 },
      { operationType: 'insert', entityType: 'user-registration', entityId: 'u1', payload: { userId: 'u1', email: 'u1@test.local', name: 'User One' }, schemaVersion: 1 },
      () => {}
    );
    closeDb();

    // Start Process A (Primary) and Process B (Standby)
    let procA = spawnBackendProcess({ port: portA, dbPath: dbA, role: 'primary', nodeId: 'codepulse', peerNodeId: 'codepulse1', peerUrl: `http://127.0.0.1:${portB}` });
    let procB = spawnBackendProcess({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: `http://127.0.0.1:${portA}` });
    procs.push(procA, procB);

    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.status === 'ok');
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(), (j: any) => j.localSequence >= 1 && j.peerConnected);

    // 1. Normal synchronization verified on health endpoints
    const memA = (await (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json()) as any;
    const memB = (await (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json()) as any;
    expect(memA.localSequence).toBe(1);
    expect(memB.localSequence).toBe(1);
    expect(memB.replicationLag).toBe(0);

    // 13. Invalid peer authentication rejected (401)
    const badAuthRes = await fetch(`http://127.0.0.1:${portB}/internal/replication/checkpoint`, {
      headers: signedGetHeaders('/internal/replication/checkpoint', 'codepulse', 'wrong-secret')
    });
    expect(badAuthRes.status).toBe(401);

    // 15. Simultaneous writer / Standby write rejection (503 STANDBY_READ_ONLY)
    const standbyWrite = await fetch(`http://127.0.0.1:${portB}/api/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Should Fail' })
    });
    expect(standbyWrite.status).toBe(503);
    const swJson = (await standbyWrite.json()) as any;
    expect(swJson.code).toBe('STANDBY_READ_ONLY');

    // 4 & 9. Stop Server B (offline / network interruption) while Primary commits seq 2
    await stopProcess(procB);
    const connA2 = new DatabaseSync(dbA);
    withReplicatedTransaction(
      connA2,
      { nodeId: 'codepulse', leadershipEpoch: 1 },
      {
        operationType: 'insert',
        entityType: 'goal',
        entityId: 'g-offline-1',
        payload: { userId: 'u1', goal: { title: 'Offline Catchup Goal', goal_type: 'problems', target: 10, start_date: '2026-12-01', end_date: '2026-12-31' } },
        schemaVersion: 1
      },
      () => {
        connA2
          .prepare(`INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date, status, created_at, updated_at) VALUES ('g-offline-1', 'u1', 'Offline Catchup Goal', 'problems', 10, '2026-12-01', '2026-12-31', 'active', datetime('now'), datetime('now'))`)
          .run();
      }
    );
    connA2.close();

    // 2. Restart Server A (Primary) and verify it preserves sequence & outbox
    await stopProcess(procA);
    procA = spawnBackendProcess({ port: portA, dbPath: dbA, role: 'primary', nodeId: 'codepulse', peerNodeId: 'codepulse1', peerUrl: `http://127.0.0.1:${portB}` });
    procs.push(procA);
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.localSequence === 2);

    // 3 & 5. Restart Server B (Standby) -> automatically catches up missing seq 2
    procB = spawnBackendProcess({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: `http://127.0.0.1:${portA}` });
    procs.push(procB);
    const syncedB = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(),
      (j: any) => j.localSequence === 2 && j.replicationLag === 0
    );
    expect(syncedB.localSequence).toBe(2);

    // 16. Recovery after abrupt process termination (SIGKILL)
    procB.kill('SIGKILL');
    await wait(200);
    procB = spawnBackendProcess({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: `http://127.0.0.1:${portA}` });
    procs.push(procB);
    const recoveredB = await waitFor(
      async () => (await fetch(`http://127.0.0.1:${portB}/health/recovery`)).json(),
      (j: any) => j.status === 'healthy' && j.incompleteRecoveryMarker === false
    );
    expect(recoveredB.status).toBe('healthy');

    // Verify Standby DB actually has the goal row
    const connBCheck = new DatabaseSync(dbB, { readOnly: true });
    const goalRow = connBCheck.prepare('SELECT id, title FROM goals WHERE id = ?').get('g-offline-1') as any;
    connBCheck.close();
    expect(goalRow).toEqual({ id: 'g-offline-1', title: 'Offline Catchup Goal' });
  }, 30000);

  it('6, 7, 12. Duplicate event delivery, out-of-order events, and corrupted event rejection', async () => {
    const { dbB } = setupTwoDbDir();
    const portB = 19321;
    const procB = spawnBackendProcess({ port: portB, dbPath: dbB, role: 'standby', nodeId: 'codepulse1', peerNodeId: 'codepulse', peerUrl: 'http://127.0.0.1:19999' });
    procs.push(procB);
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portB}/health/memory`)).json(), (j: any) => j.status === 'ok');

    const makeEnv = (seq: number, txId: string): ReplicationEnvelope => {
      const committedAt = new Date().toISOString();
      const payload = { userId: `u-${seq}`, email: `u${seq}@test.local`, name: `User ${seq}` };
      const payloadChecksum = createHash('sha256')
        .update(JSON.stringify({ transactionId: txId, sourceNodeId: 'codepulse', leadershipEpoch: 1, sequenceNumber: seq, operationType: 'insert', entityType: 'user-registration', entityId: `u-${seq}`, payload, schemaVersion: 1, committedAt }))
        .digest('hex');
      const base: Omit<ReplicationEnvelope, 'signature'> = {
        transactionId: txId,
        sourceNodeId: 'codepulse',
        leadershipEpoch: 1,
        sequenceNumber: seq,
        operationType: 'insert',
        entityType: 'user-registration',
        entityId: `u-${seq}`,
        payload,
        payloadChecksum,
        schemaVersion: 1,
        committedAt
      };
      return { ...base, signature: signReplicationEvent(base, PEER_SECRET) };
    };

    const postEvent = (env: ReplicationEnvelope) =>
      fetch(`http://127.0.0.1:${portB}/internal/replication/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CodePulse-Replication-Timestamp': String(Date.now()),
          'X-CodePulse-Replication-Auth': requestMac(env, PEER_SECRET),
          'X-CodePulse-Node-Id': 'codepulse'
        },
        body: JSON.stringify(env)
      });

    // 7. Out-of-order event (seq 2 before seq 1) -> 409 REPLICATION_SEQUENCE_GAP
    const gapRes = await postEvent(makeEnv(2, 'tx-gap-2'));
    expect(gapRes.status).toBe(409);

    // Apply seq 1
    const env1 = makeEnv(1, 'tx-ok-1');
    const okRes = await postEvent(env1);
    expect(okRes.status).toBe(200);
    expect(((await okRes.json()) as any).result).toBe('applied');

    // 6. Duplicate event delivery -> 200 duplicate
    const dupRes = await postEvent(env1);
    expect(dupRes.status).toBe(200);
    expect(((await dupRes.json()) as any).result).toBe('duplicate');

    // 12. Corrupted event rejection (tampered checksum) -> 401 REPLICATION_AUTHENTICATION_FAILED
    const corrupted = makeEnv(2, 'tx-corrupt-2');
    corrupted.payloadChecksum = '0'.repeat(64);
    const corruptRes = await postEvent(corrupted);
    expect(corruptRes.status).toBe(401);
  }, 20000);

  it('8, 10, 11. Missing event recovery via snapshot, resumable Range transfer, interrupted restore marker, and stale snapshot rejection', async () => {
    const { dir, dbA, dbB } = setupTwoDbDir();
    const portA = 19330;

    closeDb();
    process.env.DATABASE_PATH = dbA;
    initializeDatabase();
    const connA = getDb();
    initializeReplicationSchema(connA);
    connA.prepare(`INSERT INTO users (id, email, name, created_at, updated_at) VALUES ('u-snap', 'snap@test.local', 'Snap User', datetime('now'), datetime('now'))`).run();
    withReplicatedTransaction(
      connA,
      { nodeId: 'codepulse', leadershipEpoch: 2 },
      { operationType: 'insert', entityType: 'user-registration', entityId: 'u-snap', payload: { userId: 'u-snap', email: 'snap@test.local', name: 'Snap User' }, schemaVersion: 1 },
      () => {}
    );
    closeDb();

    const procA = spawnBackendProcess({ port: portA, dbPath: dbA, role: 'primary', nodeId: 'codepulse', peerNodeId: 'codepulse1', peerUrl: 'http://127.0.0.1:19998' });
    procs.push(procA);
    await waitFor(async () => (await fetch(`http://127.0.0.1:${portA}/health/memory`)).json(), (j: any) => j.status === 'ok');

    // 10. Resumable snapshot transfer (Range bytes=0-99 then bytes=100-)
    const metaRes = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot/metadata`, {
      headers: signedGetHeaders('/internal/replication/snapshot/metadata', 'codepulse1')
    });
    expect(metaRes.status).toBe(200);
    const { metadata } = (await metaRes.json()) as any;

    const part1 = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot`, {
      headers: { ...signedGetHeaders('/internal/replication/snapshot', 'codepulse1'), Range: 'bytes=0-99' }
    });
    expect(part1.status).toBe(206);
    const buf1 = Buffer.from(await part1.arrayBuffer());

    const part2 = await fetch(`http://127.0.0.1:${portA}/internal/replication/snapshot`, {
      headers: { ...signedGetHeaders('/internal/replication/snapshot', 'codepulse1'), Range: 'bytes=100-' }
    });
    expect(part2.status).toBe(206);
    const buf2 = Buffer.from(await part2.arrayBuffer());

    const assembledSnap = path.join(dir, 'assembled.sqlite');
    const assembledMeta = path.join(dir, 'assembled.meta.json');
    fs.writeFileSync(assembledSnap, Buffer.concat([buf1, buf2]));
    fs.writeFileSync(assembledMeta, JSON.stringify(metadata));

    // Restore assembled snapshot into dbB
    const restoredMeta = await restoreSqliteSnapshot(assembledSnap, assembledMeta, dbB);
    expect(restoredMeta.appliedSequence).toBe(1);

    // 11. Stale snapshot rejection & interrupted restore marker
    const olderSrc = path.join(dir, 'older-src.sqlite');
    const olderSnap = path.join(dir, 'older.sqlite');
    const olderMeta = path.join(dir, 'older.meta.json');
    const connOld = new DatabaseSync(olderSrc);
    initializeOwnershipSchema(connOld);
    initializeReplicationSchema(connOld);
    connOld.close();
    await createSqliteSnapshot(olderSrc, olderSnap, olderMeta);
    await expect(restoreSqliteSnapshot(olderSnap, olderMeta, dbB)).rejects.toThrow('SNAPSHOT_STALE_REJECTED');
    expect(fs.existsSync(`${dbB}.recovery.json`)).toBe(true);
  }, 20000);

  it('14 & 15. Stale-primary write rejection and simultaneous writer lease fencing', () => {
    const db = new DatabaseSync(':memory:');
    initializeOwnershipSchema(db);
    initializeReplicationSchema(db);
    const lease1 = acquireOwnershipLease(db, 'codepulse', 1000, 30_000, 'tok-1');
    // Simultaneous writer rejected while lease1 active
    expect(() => acquireOwnershipLease(db, 'codepulse1', 2000, 30_000, 'tok-2')).toThrow('OWNERSHIP_HELD');
    // After expiry, codepulse1 acquires epoch 2
    const lease2 = acquireOwnershipLease(db, 'codepulse1', 40_000, 30_000, 'tok-2');
    expect(lease2.leadershipEpoch).toBe(2);
    // Stale-primary (epoch 1, tok-1) rejected at commit boundary
    expect(() => assertWriteAuthority(db, 41_000, 'codepulse', lease1.leadershipEpoch, lease1.fencingToken)).toThrow(
      'FENCED_WRITE_REJECTED'
    );
    db.close();
  });
});
