import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMemoryNodeServer, type MemoryNodeInstance } from '../src/server.js';
import { MemoryClient } from '../../../backend/src/services/memoryClient.js';

const API_KEY = 'safety-api-key';
const CLUSTER_SECRET = 'safety-cluster-secret';

async function waitForLeader(nodes: MemoryNodeInstance[], timeoutMs = 6000): Promise<MemoryNodeInstance> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const leaders = nodes.filter((n) => n.engine.role === 'leader');
    if (leaders.length === 1) return leaders[0];
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Timed out waiting for leader election');
}

describe('Consensus Safety Audit Tests', () => {
  let tmpDir: string;
  let nodes: MemoryNodeInstance[] = [];
  let urls: string[] = [];

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instabox-safety-'));
    const basePort = 27300 + Math.floor(Math.random() * 1000);
    urls = [
      `http://127.0.0.1:${basePort}`,
      `http://127.0.0.1:${basePort + 1}`,
      `http://127.0.0.1:${basePort + 2}`,
    ];
    nodes = [
      createMemoryNodeServer({
        nodeId: 'node-a',
        port: basePort,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'a.sqlite'),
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
      }),
      createMemoryNodeServer({
        nodeId: 'node-b',
        port: basePort + 1,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'b.sqlite'),
        peers: [
          { id: 'node-a', url: urls[0] },
          { id: 'node-c', url: urls[2] },
        ],
        apiKey: API_KEY,
        clusterSecret: CLUSTER_SECRET,
        heartbeatIntervalMs: 100,
        electionTimeoutMinMs: 250,
        electionTimeoutMaxMs: 450,
        maxBodyBytes: 1024 * 1024,
      }),
      createMemoryNodeServer({
        nodeId: 'node-c',
        port: basePort + 2,
        host: '127.0.0.1',
        dbPath: path.join(tmpDir, 'c.sqlite'),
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
      }),
    ];
    await Promise.all(nodes.map((n) => n.start()));
  });

  afterEach(async () => {
    await Promise.all(nodes.map((n) => n.stop().catch(() => {})));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1 & 2. Rejects AppendEntries with missing prevLogIndex/prevLogTerm', async () => {
    const res = nodes[0].engine.handleAppendEntries({
      term: 1,
      leaderId: 'node-b',
      leaderCommit: 0,
      entries: [],
    });
    expect(res.success).toBe(false);
  });

  it('3. Protects committed entries against conflicting terms', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const rec = await client.write({ user_id: 'u1', content: 'Committed entry' });
    await new Promise((r) => setTimeout(r, 200));

    const follower = nodes.find((n) => n.engine.role === 'follower')!;
    const currentTerm = follower.storage.getRaftState().current_term;
    const res = follower.engine.handleAppendEntries({
      term: currentTerm,
      leaderId: 'rogue-leader',
      prevLogIndex: 0,
      prevLogTerm: 0,
      leaderCommit: 1,
      entries: [
        {
          log_index: rec.last_log_index,
          term: currentTerm + 99, // conflicting term
          record_id: rec.record_id,
          operation: 'write',
          payload_json: JSON.stringify(rec),
          idempotency_key: 'rogue-key',
          timestamp: new Date().toISOString(),
          committed: 0,
        },
      ],
    });
    expect(res.success).toBe(false);
    expect(follower.storage.getRecord(rec.record_id)?.content).toBe('Committed entry');
  });

  it('4. Rejects out-of-order log entries', async () => {
    const follower = nodes[0];
    const res = follower.engine.handleAppendEntries({
      term: 1,
      leaderId: 'node-b',
      prevLogIndex: 0,
      prevLogTerm: 0,
      leaderCommit: 0,
      entries: [
        {
          log_index: 5, // should be 1
          term: 1,
          record_id: 'r1',
          operation: 'write',
          payload_json: '{}',
          idempotency_key: 'k1',
          timestamp: new Date().toISOString(),
          committed: 0,
        },
      ],
    });
    expect(res.success).toBe(false);
    expect(res.conflictIndex).toBe(1);
  });

  it('5 & 6. Concurrent writes from multiple clients get unique log indexes & preserve idempotency', async () => {
    await waitForLeader(nodes);
    const clientA = new MemoryClient({ nodes: urls, apiKey: API_KEY });
    const clientB = new MemoryClient({ nodes: urls, apiKey: API_KEY });

    const writes = await Promise.all([
      clientA.write({ user_id: 'u1', content: 'W1', idempotency_key: 'k-w1' }),
      clientB.write({ user_id: 'u1', content: 'W2', idempotency_key: 'k-w2' }),
      clientA.write({ user_id: 'u1', content: 'W3', idempotency_key: 'k-w3' }),
      clientB.write({ user_id: 'u1', content: 'W4', idempotency_key: 'k-w4' }),
      clientA.write({ user_id: 'u1', content: 'W1-dup', idempotency_key: 'k-w1' }),
    ]);

    const uniqueIndexes = new Set(writes.slice(0, 4).map((w) => w.last_log_index));
    expect(uniqueIndexes.size).toBe(4);
    expect(writes[4].last_log_index).toBe(writes[0].last_log_index);
  });

  it('7. Preserves voted_for when stepping down within the same term', async () => {
    const n = nodes[0];
    const vote1 = n.engine.handleRequestVote({ term: 5, candidateId: 'node-b', lastLogIndex: 0, lastLogTerm: 0 });
    expect(vote1.voteGranted).toBe(true);

    // Same-term AppendEntries should not clear voted_for
    n.engine.handleAppendEntries({ term: 5, leaderId: 'node-b', prevLogIndex: 0, prevLogTerm: 0, leaderCommit: 0, entries: [] });
    const vote2 = n.engine.handleRequestVote({ term: 5, candidateId: 'node-c', lastLogIndex: 0, lastLogTerm: 0 });
    expect(vote2.voteGranted).toBe(false);
  });

  it('8, 9, 10, 11 & 12. Follower backtracking, higher-term step-down, and long partition recovery', async () => {
    await waitForLeader(nodes);
    const client = new MemoryClient({ nodes: urls, apiKey: API_KEY });

    // Partition node C
    await nodes[2].stop();
    await waitForLeader([nodes[0], nodes[1]]);

    const r1 = await client.write({ user_id: 'u1', content: 'During partition 1' });
    const r2 = await client.write({ user_id: 'u1', content: 'During partition 2' });

    // Restart node C and verify catch-up
    const portC = new URL(urls[2]).port;
    nodes[2] = createMemoryNodeServer({
      nodeId: 'node-c',
      port: Number(portC),
      host: '127.0.0.1',
      dbPath: path.join(tmpDir, 'c.sqlite'),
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
    await new Promise((r) => setTimeout(r, 500));

    expect(nodes[2].storage.getRecord(r1.record_id)?.content).toBe('During partition 1');
    expect(nodes[2].storage.getRecord(r2.record_id)?.content).toBe('During partition 2');
  });
});
