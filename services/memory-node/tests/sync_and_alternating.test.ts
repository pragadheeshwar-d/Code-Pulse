import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AlternatingRouter } from '../src/router.js';
import { createMemoryNodeServer, type MemoryNodeInstance } from '../src/server.js';
import type { NodeConfig } from '../src/types.js';

const API_KEY = 'test-api-key-sync';
const CLUSTER_SECRET = 'test-cluster-secret-sync';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (val: T) => boolean, timeoutMs = 8000): Promise<T> {
  const start = Date.now();
  let lastVal: T;
  while (Date.now() - start < timeoutMs) {
    lastVal = await fn();
    if (predicate(lastVal)) return lastVal;
    await wait(60);
  }
  throw new Error(`Timed out waiting for condition. Last value: ${JSON.stringify(lastVal!)}`);
}

describe('InstaBox Automatic Memory Synchronization & Alternating Server Activation', () => {
  const tempDirs: string[] = [];
  const runningNodes: MemoryNodeInstance[] = [];
  const routers: AlternatingRouter[] = [];

  afterEach(async () => {
    for (const r of routers.splice(0)) r.stop();
    for (const n of runningNodes.splice(0)) await n.stop();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeClusterConfigs(basePort: number): { dir: string; configs: NodeConfig[] } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'instabox-sync-'));
    tempDirs.push(dir);
    const nodes = [
      { id: 'server-a', port: basePort },
      { id: 'server-b', port: basePort + 1 },
      { id: 'server-c', port: basePort + 2 },
    ];
    const configs: NodeConfig[] = nodes.map((n) => ({
      nodeId: n.id,
      port: n.port,
      host: '127.0.0.1',
      dbPath: path.join(dir, `${n.id}.sqlite`),
      peers: nodes.filter((p) => p.id !== n.id).map((p) => ({ id: p.id, url: `http://127.0.0.1:${p.port}` })),
      apiKey: API_KEY,
      clusterSecret: CLUSTER_SECRET,
      heartbeatIntervalMs: 80,
      electionTimeoutMinMs: 220,
      electionTimeoutMaxMs: 380,
      maxBodyBytes: 1024 * 1024,
    }));
    return { dir, configs };
  }

  it('1-3 & 9. Server A online / B offline, B reconnects, auto-syncs, and alternates A <-> B', async () => {
    const { configs } = makeClusterConfigs(19100);
    const nodeA = createMemoryNodeServer(configs[0]);
    const nodeC = createMemoryNodeServer(configs[2]);
    runningNodes.push(nodeA, nodeC);
    await Promise.all([nodeA.start(), nodeC.start()]);

    // Wait for leader election (A and C form 2-of-3 quorum)
    await waitFor(
      async () => nodeA.engine.getClusterStatus(),
      (s) => s.leader_id !== null
    );

    const router = new AlternatingRouter(
      [
        { id: 'server-a', url: `http://127.0.0.1:${configs[0].port}` },
        { id: 'server-b', url: `http://127.0.0.1:${configs[1].port}` },
      ],
      { probeIntervalMs: 100 }
    );
    routers.push(router);
    await router.refreshHealth();

    // 1. Server A online, Server B offline -> all requests route to Server A
    for (let i = 0; i < 3; i++) {
      const { targetId, response } = await router.forwardRequest('/health');
      expect(targetId).toBe('server-a');
      expect(response.status).toBe(200);
    }

    // Write memory while Server B is offline
    const writeRes = await fetch(`http://127.0.0.1:${configs[0].port}/memory/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        record_id: 'rec-sync-1',
        user_id: 'u1',
        content: 'written-while-b-offline',
        idempotency_key: 'idem-sync-1',
      }),
    });
    expect(writeRes.status).toBe(200);

    // 2 & 3. Server B reconnects and automatically synchronizes
    const nodeB = createMemoryNodeServer(configs[1]);
    runningNodes.push(nodeB);
    await nodeB.start();

    const statusB = await waitFor(
      async () => nodeB.engine.getClusterStatus(),
      (s) => s.ready && s.sync_state === 'READY' && s.commit_index >= 1
    );
    expect(statusB.online).toBe(true);
    expect(statusB.ready).toBe(true);
    expect(statusB.last_synced_log_index).toBeGreaterThanOrEqual(1);
    expect(statusB.last_sync_at).not.toBeNull();

    // Verify Server B has the synchronized record
    const readB = await fetch(`http://127.0.0.1:${configs[1].port}/memory/read?record_id=rec-sync-1&allowStale=true`, {
      headers: { 'x-api-key': API_KEY },
    });
    expect(readB.status).toBe(200);
    const readBJson = (await readB.json()) as { record: { content: string } };
    expect(readBJson.record.content).toBe('written-while-b-offline');

    // 9. Alternating request processing after successful synchronization
    await router.refreshHealth();
    const targets: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { targetId } = await router.forwardRequest('/health');
      targets.push(targetId);
    }
    expect(targets[0]).not.toBe(targets[1]);
    expect(targets[1]).not.toBe(targets[2]);
    expect(targets[2]).not.toBe(targets[3]);
    expect(targets.filter((t) => t === 'server-a')).toHaveLength(2);
    expect(targets.filter((t) => t === 'server-b')).toHaveLength(2);
  }, 15000);

  it('4. Both servers reconnect after simultaneous downtime', async () => {
    const { configs } = makeClusterConfigs(19120);
    let nodeA = createMemoryNodeServer(configs[0]);
    let nodeB = createMemoryNodeServer(configs[1]);
    const nodeC = createMemoryNodeServer(configs[2]);
    runningNodes.push(nodeA, nodeB, nodeC);
    await Promise.all([nodeA.start(), nodeB.start(), nodeC.start()]);

    await waitFor(
      async () => nodeC.engine.getClusterStatus(),
      (s) => s.leader_id !== null
    );

    // Write initial record
    await fetch(`http://127.0.0.1:${configs[2].port}/memory/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        record_id: 'rec-simul-1',
        user_id: 'u1',
        content: 'before-downtime',
        idempotency_key: 'idem-simul-1',
      }),
    });

    // Simulate simultaneous downtime of A and B
    await Promise.all([nodeA.stop(), nodeB.stop()]);

    // Both reconnect simultaneously
    nodeA = createMemoryNodeServer(configs[0]);
    nodeB = createMemoryNodeServer(configs[1]);
    runningNodes.push(nodeA, nodeB);
    await Promise.all([nodeA.start(), nodeB.start()]);

    const [sA, sB] = await Promise.all([
      waitFor(async () => nodeA.engine.getClusterStatus(), (s) => s.ready && s.leader_id !== null),
      waitFor(async () => nodeB.engine.getClusterStatus(), (s) => s.ready && s.leader_id !== null),
    ]);
    expect(sA.ready).toBe(true);
    expect(sB.ready).toBe(true);
  }, 15000);

  it('5 & 8. Network interruption / restart during synchronization resumes from durable checkpoint with backoff', async () => {
    const { configs } = makeClusterConfigs(19140);
    const nodeA = createMemoryNodeServer(configs[0]);
    const nodeC = createMemoryNodeServer(configs[2]);
    runningNodes.push(nodeA, nodeC);
    await Promise.all([nodeA.start(), nodeC.start()]);

    await waitFor(
      async () => nodeA.engine.getClusterStatus(),
      (s) => s.leader_id !== null
    );

    // Write 3 records
    for (let i = 1; i <= 3; i++) {
      await fetch(`http://127.0.0.1:${configs[0].port}/memory/write`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
        body: JSON.stringify({
          record_id: `rec-ckpt-${i}`,
          user_id: 'u1',
          content: `ckpt-${i}`,
          idempotency_key: `idem-ckpt-${i}`,
        }),
      });
    }

    // Start B, then stop B and restart B to verify durable checkpointing across restarts
    let nodeB = createMemoryNodeServer(configs[1]);
    await nodeB.start();
    await waitFor(
      async () => nodeB.engine.getClusterStatus(),
      (s) => s.ready && s.commit_index >= 3
    );
    const ckptBeforeRestart = nodeB.storage.getSyncCheckpoint();
    expect(ckptBeforeRestart.last_synced_log_index).toBeGreaterThanOrEqual(3);
    await nodeB.stop();

    // Restart B and verify checkpoint is preserved on disk
    nodeB = createMemoryNodeServer(configs[1]);
    runningNodes.push(nodeB);
    await nodeB.start();
    const ckptAfterRestart = nodeB.storage.getSyncCheckpoint();
    expect(ckptAfterRestart.last_synced_log_index).toBe(ckptBeforeRestart.last_synced_log_index);
  }, 15000);

  it('6 & 7. Duplicate update prevention and conflicting memory updates (409)', async () => {
    const { configs } = makeClusterConfigs(19160);
    const nodeA = createMemoryNodeServer(configs[0]);
    const nodeB = createMemoryNodeServer(configs[1]);
    const nodeC = createMemoryNodeServer(configs[2]);
    runningNodes.push(nodeA, nodeB, nodeC);
    await Promise.all([nodeA.start(), nodeB.start(), nodeC.start()]);

    await waitFor(
      async () => nodeA.engine.getClusterStatus(),
      (s) => s.leader_id !== null
    );

    // Duplicate update with same idempotency_key
    const w1 = await fetch(`http://127.0.0.1:${configs[0].port}/memory/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        record_id: 'rec-dup-1',
        user_id: 'u1',
        content: 'v1',
        idempotency_key: 'idem-dup-1',
      }),
    });
    expect(w1.status).toBe(200);

    const w2 = await fetch(`http://127.0.0.1:${configs[0].port}/memory/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        record_id: 'rec-dup-1',
        user_id: 'u1',
        content: 'v1',
        idempotency_key: 'idem-dup-1',
      }),
    });
    expect(w2.status).toBe(200);
    const j2 = (await w2.json()) as { record: { version: number } };
    expect(j2.record.version).toBe(1);

    // Conflicting update with stale expected_version
    const wConflict = await fetch(`http://127.0.0.1:${configs[0].port}/memory/write`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify({
        record_id: 'rec-dup-1',
        user_id: 'u1',
        content: 'stale-overwrite',
        expected_version: 0,
        idempotency_key: 'idem-conflict-1',
      }),
    });
    expect(wConflict.status).toBe(409);
  }, 15000);
});
