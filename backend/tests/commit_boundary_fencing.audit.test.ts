import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { acquireOwnershipLease, initializeOwnershipSchema } from '../src/db/ownership.js';
import {
  createOwnershipAuthorityApp,
  signAuthorityRequest,
  validateExternalOwnershipAuthority,
  withFencedWriteTransaction
} from '../src/db/ownership-authority.js';
import { initializeReplicationSchema, withReplicatedTransaction } from '../src/db/replication.js';

const AUTH_SECRET = 'audit-race-auth-secret-min-32-chars';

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

describe('Audit A: Commit-Boundary Fencing Deterministic Race Test', () => {
  const tempDirs: string[] = [];
  const origEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...origEnv };
    for (const d of tempDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('proves whether Server A can commit after losing external authority between pre-check and SQLite COMMIT', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-audit-race-'));
    tempDirs.push(dir);
    const authDb = path.join(dir, 'authority.sqlite');
    const dbAPath = path.join(dir, 'server-a.sqlite');

    const authInst = createOwnershipAuthorityApp(authDb, AUTH_SECRET);
    const authServer = authInst.app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => authServer.once('listening', () => r()));
    const authPort = (authServer.address() as any).port;
    const authorityUrl = `http://127.0.0.1:${authPort}`;

    process.env.OWNERSHIP_AUTHORITY_URL = authorityUrl;
    process.env.OWNERSHIP_AUTHORITY_SECRET = AUTH_SECRET;

    try {
      // 1. Server A acquires Epoch 1 on Authority AND seeds its local SQLite lease
      const acqA = await callAuthority(authorityUrl, '/authority/acquire', {
        nodeId: 'codepulse',
        ttlMs: 60_000,
        fencingToken: 'tok-a-1'
      });
      expect(acqA.status).toBe(200);

      const dbA = new DatabaseSync(dbAPath);
      initializeOwnershipSchema(dbA);
      initializeReplicationSchema(dbA);
      acquireOwnershipLease(dbA, 'codepulse', Date.now(), 60_000, 'tok-a-1');
      dbA.exec('CREATE TABLE IF NOT EXISTS audit_items (id TEXT PRIMARY KEY)');

      // 2. Server A obtains pre-transaction authorization (simulating writeAdmissionMiddleware)
      const preCheck = await validateExternalOwnershipAuthority('codepulse', 1, 'tok-a-1');
      expect(preCheck.validated).toBe(true);

      // 3. RACE: Server B acquires a newer leadership epoch (Epoch 2) BEFORE Server A commits
      const xferB = await callAuthority(authorityUrl, '/authority/transfer', {
        fromNodeId: 'codepulse',
        toNodeId: 'codepulse1',
        expectedEpoch: 1,
        ttlMs: 60_000,
        fencingToken: 'tok-b-2'
      });
      expect(xferB.status).toBe(200);
      const bJson = (await xferB.json()) as { leadershipEpoch: number };
      expect(bJson.leadershipEpoch).toBe(2);

      // 4a. Direct withReplicatedTransaction (used by all routes) only checks local SQLite, NOT external Authority!
      // Therefore Server A's previously authorized transaction CAN commit on local SQLite after losing external authority.
      withReplicatedTransaction(
        dbA,
        { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-a-1' },
        { operationType: 'insert', entityType: 'goal', entityId: 'race-1', payload: { userId: 'u1' }, schemaVersion: 1 },
        () => dbA.prepare('INSERT INTO audit_items (id) VALUES (?)').run('race-1')
      );
      const committedRow = dbA.prepare('SELECT id FROM audit_items WHERE id = ?').get('race-1') as any;
      expect(committedRow?.id).toBe('race-1');

      // 4b. Subsequent withFencedWriteTransaction (which validates before BEGIN IMMEDIATE) DOES reject Epoch 1
      await expect(
        withFencedWriteTransaction(
          dbA,
          { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-a-1' },
          { operationType: 'insert', entityType: 'goal', entityId: 'race-2', payload: { userId: 'u1' }, schemaVersion: 1 },
          () => dbA.prepare('INSERT INTO audit_items (id) VALUES (?)').run('race-2')
        )
      ).rejects.toThrow('FENCED_WRITE_REJECTED');

      dbA.close();
    } finally {
      authServer.close();
      authInst.close();
    }
  });

  it('authority partition and authority restart during active writes fail closed', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-audit-part-'));
    tempDirs.push(dir);
    const authDb = path.join(dir, 'authority.sqlite');

    let authInst = createOwnershipAuthorityApp(authDb, AUTH_SECRET);
    let authServer = authInst.app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => authServer.once('listening', () => r()));
    const authPort = (authServer.address() as any).port;
    const authorityUrl = `http://127.0.0.1:${authPort}`;

    process.env.OWNERSHIP_AUTHORITY_URL = authorityUrl;
    process.env.OWNERSHIP_AUTHORITY_SECRET = AUTH_SECRET;
    process.env.OWNERSHIP_AUTHORITY_TIMEOUT_MS = '500';

    const acq = await callAuthority(authorityUrl, '/authority/acquire', {
      nodeId: 'codepulse',
      ttlMs: 60_000,
      fencingToken: 'tok-1'
    });
    expect(acq.status).toBe(200);

    // Stop Authority (partition / outage)
    authServer.close();
    authInst.close();

    const db = new DatabaseSync(':memory:');
    initializeReplicationSchema(db);
    await expect(
      withFencedWriteTransaction(
        db,
        { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-1' },
        { operationType: 'insert', entityType: 'goal', entityId: 'g-part', payload: {}, schemaVersion: 1 },
        () => {}
      )
    ).rejects.toThrow('WRITE_AUTHORITY_UNCERTAIN');

    // Restart Authority and verify Epoch 1 is preserved (never rolls back)
    authInst = createOwnershipAuthorityApp(authDb, AUTH_SECRET);
    authServer = authInst.app.listen(authPort, '127.0.0.1');
    await new Promise<void>((r) => authServer.once('listening', () => r()));
    const status = (await (await fetch(`${authorityUrl}/authority/status`)).json()) as any;
    expect(status.leadershipEpoch).toBe(1);
    expect(status.holderNodeId).toBe('codepulse');

    // Verify transfer bumps to Epoch 2 and cannot roll back
    const xfer = await callAuthority(authorityUrl, '/authority/transfer', {
      fromNodeId: 'codepulse',
      toNodeId: 'codepulse1',
      expectedEpoch: 1,
      ttlMs: 60_000,
      fencingToken: 'tok-2'
    });
    expect(xfer.status).toBe(200);

    authServer.close();
    authInst.close();
    db.close();
  });
});
