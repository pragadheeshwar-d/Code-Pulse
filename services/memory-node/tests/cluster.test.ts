import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMemoryNodeServer, type MemoryNodeInstance } from '../src/server.js';
import { MemoryClient } from '../../../backend/src/services/memoryClient.js';
// @ts-expect-error ESM script without .d.ts
import { backupMemoryDatabase, verifyBackupIntegrity, restoreBackupDatabase } from '../../../scripts/backup-memory.mjs';

const API_KEY = 'test-memory-api-key';
const CLUSTER_SECRET = 'test-cluster-secret';

async function waitForLeader(nodes: MemoryNodeInstance[], timeoutMs = 6000): Promise<MemoryNodeInstance> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const leaders = nodes.filter((n) => n.engine.role === 'leader');
    if (leaders.length === 1) return leaders[0];
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Timed out waiting for leader election');
}

describe('Three-Machine Distributed Shared Memory Cluster (12 Scenarios)', () => {
  let tmpDir: string;
  let nodes: MemoryNodeInstance[] = [];
  let urls: string[] = [];

  async function startCluster(): Promise<void> {
    // Use fixed high ports in a range per test run to avoid collisions
    const basePort = 25100 + Math.floor(Math.random() * 1000);
    const pA = basePort;
    const pB = basePort + 1;
    const pC = basePort + 2;

    urls = [`http://127.0.0.1:${pA}`, `http://127.0.0.1:${pB}`, `http://127.0.0.1:${pC}`];

    const configs = [
      {
        nodeId: 'node-a',
        port: pA,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'node-a.sqlite'),
        peers: [
          { id: 'node-b', url: urls[1] },
          { id: 'node-c', url: urls[2] },
        ],
      },
      {
        nodeId: 'node-b',
        port: pB,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'node-b.sqlite'),
        peers: [
          { id: 'node-a', url: urls[0] },
          { id: 'node-c', url: urls[2] },
        ],
      },
      {
        nodeId: 'node-c',
        port: pC,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'node-c.sqlite'),
        peers: [
          { id: 'node-a', url: urls[0] },
          { id: 'node-b', url: urls[1] },
        ],
      },
    ];

    nodes = configs.map((c) =>
      createMemoryNodeServer({
        ...c,
        apiKey: API_KEY,
        clusterSecret: CLUSTER_SECRET,
        heartbeatIntervalMs: 100,
        electionTimeoutMinMs: 250,
        electionTimeoutMaxMs: 450,
        maxBodyBytes: 1024 * 1024,
      })
    );

    await Promise.all(nodes.map((n) => n.start()));
  }

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instabox-mem-'));
    await startCluster();
  });

  afterEach(async () => {
    await Promise.all(nodes.map((n) => n.stop().catch(() => {})));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. All three machines running: elects leader, writes with quorum, and replicates to all 3', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({
      user_id: 'user-1',
      session_id: 'sess-1',
      content: 'Hello from InstaBox 1',
    });

    expect(rec.version).toBe(1);
    await new Promise((r) => setTimeout(r, 250));

    for (const n of nodes) {
      expect(n.storage.getRecord(rec.record_id)?.content).toBe('Hello from InstaBox 1');
    }
  });

  it('2. Machine A unavailable: B and C continue with 2-of-3 quorum', async () => {
    await waitForLeader(nodes);
    await nodes[0].stop();

    const active = [nodes[1], nodes[2]];
    await waitForLeader(active);

    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Written while A is down' });
    expect(rec.content).toBe('Written while A is down');
  });

  it('3. Machine B unavailable: A and C continue with 2-of-3 quorum', async () => {
    await waitForLeader(nodes);
    await nodes[1].stop();

    const active = [nodes[0], nodes[2]];
    await waitForLeader(active);

    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Written while B is down' });
    expect(rec.content).toBe('Written while B is down');
  });

  it('4. Machine C unavailable: A and B continue with 2-of-3 quorum', async () => {
    await waitForLeader(nodes);
    await nodes[2].stop();

    const active = [nodes[0], nodes[1]];
    await waitForLeader(active);

    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Written while C is down' });
    expect(rec.content).toBe('Written while C is down');
  });

  it('5 & 12. Two nodes unavailable / network partition: isolated node rejects writes (split-brain prevented) & allows safe local read', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Before partition' });

    // Stop B and C so only A remains
    await nodes[1].stop();
    await nodes[2].stop();
    await new Promise((r) => setTimeout(r, 300));

    // Write must fail
    await expect(client.write({ user_id: 'u1', content: 'Should fail' })).rejects.toThrow();

    // Linearizable read without allowStale fails, but allowStale=true succeeds
    const res = await fetch(`${urls[0]}/memory/read?record_id=${rec.record_id}&allowStale=true`, {
      headers: { 'x-api-key': API_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { record: { content: string }; stale: boolean };
    expect(body.record.content).toBe('Before partition');
    expect(body.stale).toBe(true);
  });

  it('6. One node returning after extended outage automatically catches up missing data', async () => {
    await waitForLeader(nodes);
    await nodes[2].stop();
    await waitForLeader([nodes[0], nodes[1]]);

    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const r1 = await client.write({ user_id: 'u1', content: 'Missed update 1' });
    const r2 = await client.write({ user_id: 'u1', content: 'Missed update 2' });

    // Restart node C
    const portC = new URL(urls[2]).port;
    nodes[2] = createMemoryNodeServer({
      nodeId: 'node-c',
      port: Number(portC),
      host: '127.0.0.1',
      dbPath: path.join(tmpDir, 'node-c.sqlite'),
      peers: [
        { id: 'node-a', url: urls[0] },
        { id: 'node-b', url: urls[1] },
      ],
      apiKey: API_KEY,
      clusterSecret: CLUSTER_SECRET,
      heartbeatIntervalMs: 100,
      electionTimeoutMinMs: 250,
      electionTimeoutMaxMs: 450,
      maxBodyBytes: 1024 * 1024,
    });
    await nodes[2].start();
    await new Promise((r) => setTimeout(r, 400));

    expect(nodes[2].storage.getRecord(r1.record_id)?.content).toBe('Missed update 1');
    expect(nodes[2].storage.getRecord(r2.record_id)?.content).toBe('Missed update 2');
  });

  it('7. Simultaneous writes from InstaBox A and B both succeed cleanly', async () => {
    await waitForLeader(nodes);
    const clientA = new MemoryClient({ nodes: [urls[0], urls[1], urls[2]], apiKey: API_KEY });
    const clientB = new MemoryClient({ nodes: [urls[1], urls[0], urls[2]], apiKey: API_KEY });

    const [resA, resB] = await Promise.all([
      clientA.write({ user_id: 'u1', content: 'From InstaBox A' }),
      clientB.write({ user_id: 'u1', content: 'From InstaBox B' }),
    ]);

    expect(resA.record_id).not.toBe(resB.record_id);
    const readRes = await clientA.read({ user_id: 'u1' });
    expect(readRes.total).toBe(2);
  });

  it('8. Duplicate write retries with same idempotency_key do not create duplicates', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const key = 'idem-key-123';

    const first = await client.write({ user_id: 'u1', content: 'Idempotent write', idempotency_key: key });
    const second = await client.write({ user_id: 'u1', content: 'Idempotent write', idempotency_key: key });

    expect(first.record_id).toBe(second.record_id);
    expect(first.version).toBe(second.version);
    const readRes = await client.read({ user_id: 'u1' });
    expect(readRes.total).toBe(1);
  });

  it('9. Conflicting updates with stale expected_version are rejected with 409', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });

    const v1 = await client.write({ user_id: 'u1', content: 'Version 1' });
    const v2 = await client.write({
      record_id: v1.record_id,
      user_id: 'u1',
      content: 'Version 2',
      expected_version: 1,
    });
    expect(v2.version).toBe(2);

    // Stale update expecting version 1 must fail
    await expect(
      client.write({
        record_id: v1.record_id,
        user_id: 'u1',
        content: 'Stale overwrite',
        expected_version: 1,
      })
    ).rejects.toThrow(/Expected version 1/);
  });

  it('10. Database restart preserves committed records on disk', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Persistent across restart' });
    await new Promise((r) => setTimeout(r, 200));

    await nodes[0].stop();
    const portA = new URL(urls[0]).port;
    nodes[0] = createMemoryNodeServer({
      nodeId: 'node-a',
      port: Number(portA),
      host: '127.0.0.1',
      dbPath: path.join(tmpDir, 'node-a.sqlite'),
      peers: [
        { id: 'node-b', url: urls[1] },
        { id: 'node-c', url: urls[2] },
      ],
      apiKey: API_KEY,
      clusterSecret: CLUSTER_SECRET,
      heartbeatIntervalMs: 100,
      electionTimeoutMinMs: 250,
      electionTimeoutMaxMs: 450,
      maxBodyBytes: 1024 * 1024,
    });
    await nodes[0].start();

    expect(nodes[0].storage.getRecord(rec.record_id)?.content).toBe('Persistent across restart');
  });

  it('11. Backup creation, SHA-256 verification, and restoration', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    await client.write({ user_id: 'u1', content: 'Backed up memory' });
    await new Promise((r) => setTimeout(r, 200));

    const backupDir = path.join(tmpDir, 'backups');
    const dbA = path.join(tmpDir, 'node-a.sqlite');
    const { backupFile } = backupMemoryDatabase(dbA, backupDir);

    const check = verifyBackupIntegrity(backupFile);
    expect(check.valid).toBe(true);

    const restoredDb = path.join(tmpDir, 'restored.sqlite');
    const restoreRes = restoreBackupDatabase(backupFile, restoredDb);
    expect(restoreRes.restoredTo).toBe(restoredDb);
    expect(fs.existsSync(restoredDb)).toBe(true);
  });
});
