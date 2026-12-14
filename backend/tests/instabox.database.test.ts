import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';
import { closeDb, getDb } from '../src/db/database.js';
import { initializeOwnershipSchema, assertWriteAuthority, acquireOwnershipLease } from '../src/db/ownership.js';
import { withReplicatedTransaction } from '../src/db/replication.js';

describe('InstaBox SQLite role and ownership boundaries', () => {
  const originalEnv = { ...process.env };
  let server: any;

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.NODE_ROLE = 'standby';
    process.env.ENABLE_AUTO_SYNC = 'false';
    delete process.env.WRITE_AUTHORITY_REQUIRED;
    const app = createApp();
    server = app.listen(0);
  });

  afterEach(() => {
    server?.close();
    closeDb();
    process.env = { ...originalEnv };
  });

  it('reports standby readiness without allowing application writes', async () => {
    const address = server.address();
    const ready = await fetch(`http://localhost:${address.port}/health/ready`);
    expect(ready.status).toBe(200);
    expect((await ready.json()).role).toBe('standby');

    const write = await fetch(`http://localhost:${address.port}/api/profile`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'blocked-on-standby' })
    });
    expect(write.status).toBe(503);
    expect((await write.json()).code).toBe('STANDBY_READ_ONLY');
  });

  it('rejects missing and stale ownership authority', () => {
    const db = getDb();
    initializeOwnershipSchema(db);
    delete process.env.REPLICATION_NODE_ID;
    delete process.env.REPLICATION_LEADERSHIP_EPOCH;
    delete process.env.REPLICATION_FENCING_TOKEN;
    expect(() => assertWriteAuthority(db)).toThrow('WRITE_AUTHORITY_UNAVAILABLE');
    process.env.NODE_ROLE = 'primary';
    process.env.REPLICATION_NODE_ID = 'node-a';
    process.env.REPLICATION_LEADERSHIP_EPOCH = '7';
    process.env.REPLICATION_FENCING_TOKEN = 'token-a';

    const hash = createHash('sha256').update('token-a').digest('hex');
    db.prepare(`UPDATE ownership_state SET holder_node_id = ?, leadership_epoch = ?, fencing_token_hash = ?, lease_expires_at = ? WHERE id = 1`)
      .run('node-a', 7, hash, Date.now() - 1);
    expect(() => assertWriteAuthority(db)).toThrow('FENCED_WRITE_REJECTED');
  });

  it('serializes ownership transition before a fenced mutation', () => {
    const db = getDb();
    const baseTime = Date.now();
    const leaseA = acquireOwnershipLease(db, 'node-a', baseTime, 30_000, 'token-a');
    process.env.NODE_ROLE = 'primary';
    process.env.REPLICATION_NODE_ID = leaseA.holderNodeId;
    process.env.REPLICATION_LEADERSHIP_EPOCH = String(leaseA.leadershipEpoch);
    process.env.REPLICATION_FENCING_TOKEN = leaseA.fencingToken;
    process.env.WRITE_AUTHORITY_REQUIRED = 'true';

    withReplicatedTransaction(db, { nodeId: 'node-a', leadershipEpoch: 1, fencingToken: 'token-a' }, {
      operationType: 'insert', entityType: 'fence-test', entityId: 'before-transition', payload: {}, schemaVersion: 1
    }, () => db.prepare('CREATE TABLE IF NOT EXISTS fence_test (id TEXT PRIMARY KEY)').run());

    const leaseB = acquireOwnershipLease(db, 'node-b', baseTime + 40_000, 30_000, 'token-b');
    expect(leaseB.leadershipEpoch).toBe(2);
    process.env.REPLICATION_NODE_ID = 'node-a';
    process.env.REPLICATION_LEADERSHIP_EPOCH = '1';
    process.env.REPLICATION_FENCING_TOKEN = 'token-a';
    expect(() => withReplicatedTransaction(db, { nodeId: 'node-a', leadershipEpoch: 1, fencingToken: 'token-a' }, {
      operationType: 'insert', entityType: 'fence-test', entityId: 'after-transition', payload: {}, schemaVersion: 1
    }, () => db.prepare('INSERT INTO fence_test (id) VALUES (?)').run('after-transition'))).toThrow('FENCED_WRITE_REJECTED');
    expect(db.prepare("SELECT COUNT(*) AS count FROM fence_test WHERE id = 'after-transition'").get()).toEqual({ count: 0 });
  });
});
