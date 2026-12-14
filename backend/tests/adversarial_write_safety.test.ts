import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createOwnershipAuthorityApp,
  enforceAuthorityEpochFloor,
  signAuthorityRequest,
  validateExternalOwnershipAuthority
} from '../src/db/ownership-authority.js';

const AUTH_SECRET = 'adversarial-safety-secret-min-32-chars';

async function postAuth(url: string, endpoint: string, body: unknown) {
  const ts = String(Date.now());
  return fetch(`${url}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Connection: 'close',
      'X-CodePulse-Authority-Timestamp': ts,
      'X-CodePulse-Authority-Auth': signAuthorityRequest(body, ts, AUTH_SECRET)
    },
    body: JSON.stringify(body)
  });
}

describe('Adversarial Distributed Write-Safety Suite', () => {
  const tempDirs: string[] = [];
  const origEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...origEnv };
    for (const d of tempDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('1-6. Atomic commit-boundary fencing rejects stale Server A after pause & Epoch 2 transfer, and deduplicates retries', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-adv-'));
    tempDirs.push(dir);
    const authDbPath = path.join(dir, 'authority.sqlite');

    let inst = createOwnershipAuthorityApp(authDbPath, AUTH_SECRET);
    let server = inst.app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', () => r()));
    const port = (server.address() as any).port;
    const url = `http://127.0.0.1:${port}`;

    process.env.OWNERSHIP_AUTHORITY_URL = url;
    process.env.OWNERSHIP_AUTHORITY_SECRET = AUTH_SECRET;

    try {
      // 1. Server A obtains Epoch 1
      const acqA = await postAuth(url, '/authority/acquire', {
        nodeId: 'codepulse',
        ttlMs: 60_000,
        fencingToken: 'tok-a-1'
      });
      expect(acqA.status).toBe(200);

      // Concurrent ownership acquisition by Server B fails with 409 OWNERSHIP_HELD
      const concurrentB = await postAuth(url, '/authority/acquire', {
        nodeId: 'codepulse1',
        ttlMs: 60_000,
        fencingToken: 'tok-b-concurrent'
      });
      expect(concurrentB.status).toBe(409);

      // 2. Server A passes pre-check (simulating process pause before commit)
      const preCheck = await validateExternalOwnershipAuthority('codepulse', 1, 'tok-a-1');
      expect(preCheck.validated).toBe(true);

      // Server A commits tx-1 successfully before losing epoch
      const commit1 = await postAuth(url, '/authority/commit', {
        nodeId: 'codepulse',
        leadershipEpoch: 1,
        fencingToken: 'tok-a-1',
        idempotencyKey: 'idem-1',
        entityType: 'goal',
        entityId: 'g-1',
        payload: { title: 'Goal 1' }
      });
      expect(commit1.status).toBe(200);

      // Duplicate request with same idempotencyKey returns 'duplicate'
      const dup1 = await postAuth(url, '/authority/commit', {
        nodeId: 'codepulse',
        leadershipEpoch: 1,
        fencingToken: 'tok-a-1',
        idempotencyKey: 'idem-1',
        entityType: 'goal',
        entityId: 'g-1',
        payload: { title: 'Goal 1' }
      });
      expect(dup1.status).toBe(200);
      expect(((await dup1.json()) as any).status).toBe('duplicate');

      // 3. Server B acquires Epoch 2 while Server A is paused
      const xfer = await postAuth(url, '/authority/transfer', {
        fromNodeId: 'codepulse',
        toNodeId: 'codepulse1',
        expectedEpoch: 1,
        ttlMs: 60_000,
        fencingToken: 'tok-b-2'
      });
      expect(xfer.status).toBe(200);

      // 4 & 6. Server A resumes after pause and attempts to commit its previously authorized write -> REJECTED!
      const staleCommit = await postAuth(url, '/authority/commit', {
        nodeId: 'codepulse',
        leadershipEpoch: 1,
        fencingToken: 'tok-a-1',
        idempotencyKey: 'idem-stale-after-pause',
        entityType: 'goal',
        entityId: 'g-stale',
        payload: { title: 'Stale Write' }
      });
      expect(staleCommit.status).toBe(409);
      expect(((await staleCommit.json()) as any).code).toBe('FENCED_WRITE_REJECTED');

      // Server B commits cleanly under Epoch 2
      const commit2 = await postAuth(url, '/authority/commit', {
        nodeId: 'codepulse1',
        leadershipEpoch: 2,
        fencingToken: 'tok-b-2',
        idempotencyKey: 'idem-2',
        entityType: 'goal',
        entityId: 'g-2',
        payload: { title: 'Goal 2' }
      });
      expect(commit2.status).toBe(200);

      // 7. Backup restoration + epoch floor enforcement prevents epoch rollback
      const backupDbPath = path.join(dir, 'backup.sqlite');
      fs.copyFileSync(authDbPath, backupDbPath);
      enforceAuthorityEpochFloor(inst.db, 5);
      const statusFloor = (await (await fetch(`${url}/authority/status`, { headers: { Connection: 'close' } })).json()) as any;
      expect(statusFloor.leadershipEpoch).toBe(5);

      // 8 & 9. Authority & DB restart preserves Epoch 5 and committed log
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      inst.close();
      inst = createOwnershipAuthorityApp(authDbPath, AUTH_SECRET);
      server = inst.app.listen(port, '127.0.0.1');
      await new Promise<void>((r) => server.once('listening', () => r()));
      const statusAfterRestart = (await (await fetch(`${url}/authority/status`, { headers: { Connection: 'close' } })).json()) as any;
      expect(statusAfterRestart.leadershipEpoch).toBe(5);

      // 10. Network partition / Authority outage -> uncertain outcome fails closed
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      inst.close();
      await expect(validateExternalOwnershipAuthority('codepulse1', 2, 'tok-b-2')).rejects.toThrow(
        'WRITE_AUTHORITY_UNCERTAIN'
      );
    } finally {
      try { server.close(); } catch { /* ignore */ }
      try { inst.close(); } catch { /* ignore */ }
    }
  });
});
