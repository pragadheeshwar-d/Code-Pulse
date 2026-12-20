import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';
import { openTursoReplica } from '../src/db/turso.js';

describe('Backend Failover & Multi-Node Readiness', () => {
  let server: any;
  let port: number;
  const origEnv = { ...process.env };

  beforeEach(() => {
    closeDb();
    delete process.env.DATABASE_URL;
    delete process.env.DB_DIALECT;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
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

  it('exposes version, nodeRole, autoSyncEnabled, and dbMode in /health (sqlite-local isolated)', async () => {
    const res = await fetch(`http://localhost:${port}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.version).toBe('2026.12.08-test');
    expect(body.nodeRole).toBe('backup');
    expect(body.autoSyncEnabled).toBe(false);
    expect(body.dbMode).toBe('sqlite-local');
  });

  it('reports postgresql dbMode in /health when DB_DIALECT=postgres is configured', async () => {
    process.env.DB_DIALECT = 'postgres';
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/codepulse_test';
    const res = await fetch(`http://localhost:${port}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dbMode).toBe('postgresql');
  });

  it('rejects authoritative SQLite initialization in production mode', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.VITEST;
    expect(() => getDb()).toThrow(/SQLITE_DISABLED_IN_PRODUCTION/);
  });

  it('validates TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before opening replica', () => {
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    expect(() => openTursoReplica(':memory:')).toThrow(/TURSO_DATABASE_URL/);

    process.env.TURSO_DATABASE_URL = 'libsql://codepulse-example.turso.io';
    expect(() => openTursoReplica('/tmp/test.sqlite')).toThrow(/TURSO_AUTH_TOKEN/);
  });
});
