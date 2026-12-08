import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb } from '../src/db/database.js';
import { openTursoReplica } from '../src/db/turso.js';

describe('Backend Failover & Multi-Node Readiness', () => {
  let server: any;
  let port: number;
  const origEnv = { ...process.env };

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.APP_VERSION = '2026.12.08-test';
    process.env.NODE_ROLE = 'backup';
    process.env.ENABLE_AUTO_SYNC = 'false';
    initializeDatabase();
    const app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterEach(() => {
    if (server) server.close();
    closeDb();
    process.env = { ...origEnv };
  });

  it('exposes version, nodeRole, autoSyncEnabled, and dbMode in /health', async () => {
    const res = await fetch(`http://localhost:${port}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.version).toBe('2026.12.08-test');
    expect(body.nodeRole).toBe('backup');
    expect(body.autoSyncEnabled).toBe(false);
    expect(body.dbMode).toBe('sqlite-local');
  });

  it('validates TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before opening replica', () => {
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    expect(() => openTursoReplica(':memory:')).toThrow(/TURSO_DATABASE_URL/);

    process.env.TURSO_DATABASE_URL = 'libsql://codepulse-example.turso.io';
    expect(() => openTursoReplica('/tmp/test.sqlite')).toThrow(/TURSO_AUTH_TOKEN/);
  });
});
