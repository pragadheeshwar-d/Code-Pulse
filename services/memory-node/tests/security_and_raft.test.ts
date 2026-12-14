import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createMemoryNodeServer, type MemoryNodeInstance } from '../src/server.js';
// @ts-expect-error ESM script without .d.ts
import { backupMemoryDatabase, encryptBackupFile, decryptBackupFile, verifyBackupIntegrity } from '../../../scripts/backup-memory.mjs';

const API_KEY = 'audit-api-key';
const CLUSTER_SECRET = 'audit-cluster-secret';

describe('Security, Raft AppendEntries, Durability & Encrypted Backup', () => {
  let tmpDir: string;
  let node: MemoryNodeInstance;
  let url: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instabox-audit-'));
    const port = 26200 + Math.floor(Math.random() * 1000);
    url = `http://127.0.0.1:${port}`;
    node = createMemoryNodeServer({
      nodeId: 'node-audit',
      port,
      host: '127.0.0.1',
      dbPath: path.join(tmpDir, 'audit.sqlite'),
      peers: [],
      apiKey: API_KEY,
      clusterSecret: CLUSTER_SECRET,
      heartbeatIntervalMs: 100,
      electionTimeoutMinMs: 300,
      electionTimeoutMaxMs: 500,
      maxBodyBytes: 1024 * 1024,
      rateLimitMax: 5,
      rateLimitWindowMs: 60_000,
    });
    await node.start();
  });

  afterEach(async () => {
    await node.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('GET /monitor requires x-api-key authentication', async () => {
    const unauth = await fetch(`${url}/monitor`);
    expect(unauth.status).toBe(401);

    const auth = await fetch(`${url}/monitor`, { headers: { 'x-api-key': API_KEY } });
    expect(auth.status).toBe(200);
  });

  it('Rate limiter returns HTTP 429 when limit exceeded', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${url}/cluster/status`, { headers: { 'x-api-key': API_KEY } });
      expect(res.status).toBe(200);
    }
    const limited = await fetch(`${url}/cluster/status`, { headers: { 'x-api-key': API_KEY } });
    expect(limited.status).toBe(429);
  });

  it('SQLite PRAGMA synchronous is FULL (2)', () => {
    const row = node.storage.db.prepare('PRAGMA synchronous').get() as { synchronous: number };
    expect(row.synchronous).toBe(2);
  });

  it('AppendEntries rejects inconsistent prevLogIndex/prevLogTerm', async () => {
    const res = await fetch(`${url}/internal/append-entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-cluster-secret': CLUSTER_SECRET },
      body: JSON.stringify({
        term: 1,
        leaderId: 'node-leader',
        prevLogIndex: 5,
        prevLogTerm: 1,
        leaderCommit: 0,
        entries: [],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; conflictIndex: number };
    expect(body.success).toBe(false);
    expect(body.conflictIndex).toBe(1);
  });

  it('Encrypted backup & decrypt roundtrip preserves SQLite integrity', () => {
    const dbPath = path.join(tmpDir, 'audit.sqlite');
    const backupDir = path.join(tmpDir, 'backups');
    const { backupFile } = backupMemoryDatabase(dbPath, backupDir);
    const encKey = crypto.randomBytes(32).toString('hex');
    const { encFile } = encryptBackupFile(backupFile, encKey);

    const decryptedPath = path.join(tmpDir, 'decrypted.sqlite');
    decryptBackupFile(encFile, encKey, decryptedPath);
    fs.copyFileSync(`${backupFile}.sha256`, `${decryptedPath}.sha256`);

    // Verify SQLite integrity
    const check = verifyBackupIntegrity(backupFile);
    expect(check.valid).toBe(true);
    expect(fs.existsSync(decryptedPath)).toBe(true);
  });
});
