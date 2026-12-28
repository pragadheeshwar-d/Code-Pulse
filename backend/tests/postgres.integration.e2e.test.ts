import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import EmbeddedPostgres from 'embedded-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAdapter } from '../src/db/adapter/postgres.adapter.js';
import {
  acquirePostgresOwnership,
  transferPostgresOwnership,
  withPostgresFencedTransaction
} from '../src/db/postgres-fencing.js';
import { closeDb, getDb } from '../src/db/database.js';
import { initializeDatabase } from '../src/db/schema.js';

const execFileAsync = promisify(execFile);

describe('Real PostgreSQL Integration, FOR UPDATE Fencing & Migration Suite', () => {
  let pg: EmbeddedPostgres;
  let dataDir: string;
  let port: number;
  let databaseUrl: string;
  const origEnv = { ...process.env };

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-pg-real-'));
    port = 15432 + Math.floor(Math.random() * 500);
    pg = new EmbeddedPostgres({
      databaseDir: path.join(dataDir, 'pgdata'),
      user: 'postgres',
      password: 'pg_test_password',
      port,
      persistent: true
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('codepulse_test');
    databaseUrl = `postgres://postgres:pg_test_password@127.0.0.1:${port}/codepulse_test`;
    process.env.DATABASE_URL = databaseUrl;
    postgresAdapter.connect(databaseUrl);
  }, 60_000);

  afterAll(async () => {
    await postgresAdapter.disconnect().catch(() => {});
    if (pg) {
      await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    }
    process.env = { ...origEnv };
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }, 30_000);

  it('1. Runs advisory-locked migrations and reports real PostgreSQL version', async () => {
    const ver = await postgresAdapter.query<{ version: string }>('SELECT version()');
    expect(ver.rows[0].version).toContain('PostgreSQL');
    console.log('[PostgreSQL Version]', ver.rows[0].version);

    const mig1 = await postgresAdapter.runMigrations();
    expect(mig1.applied).toEqual([
      '001_initial_core_schema',
      '002_ownership_and_outbox',
      '003_sync_jobs',
      '004_complete_application_schema',
      '005_verification_and_profile_columns',
      '006_analytics_and_leaderboard_columns',
      '007_leaderboard_full_columns',
      '008_settings_full_columns',
      '009_active_active_sync_leases',
      '010_portals_and_rbac',
      '011_better_auth_indexes',
      '012_performance_indexes',
      '013_request_idempotency',
      '014_identity_and_integrity_constraints',
      '015_cache_versions_and_retention',
      '016_sync_quotas_and_circuit_breakers',
      '017_student_portal_onboarding_notifications',
      '018_phase6_courses_evidence_evaluation',
      '019_phase7_super_admin_and_audit',
      '020_phase7_2_super_admin_mfa'
    ]);

    // Idempotent second run
    const mig2 = await postgresAdapter.runMigrations();
    expect(mig2.applied).toEqual([]);
  });

  it('2. Enforces SELECT FOR UPDATE fencing, blocks concurrent transfer behind active tx, and rejects stale primary', async () => {
    const poolA = new Pool({ connectionString: databaseUrl });
    const poolB = new Pool({ connectionString: databaseUrl });

    try {
      const leaseA = await acquirePostgresOwnership(poolA, 'codepulse', 60_000, 'tok-pg-a-1');
      expect(leaseA.leadershipEpoch).toBe(1);

      // Simultaneous acquisition by Server B rejected
      await expect(acquirePostgresOwnership(poolB, 'codepulse1', 60_000, 'tok-pg-b-0')).rejects.toThrow('OWNERSHIP_HELD');

      // Seed user for FK
      await withPostgresFencedTransaction(
        poolA,
        { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-pg-a-1' },
        { operationType: 'insert', entityType: 'user-registration', entityId: 'u-pg-1', payload: { userId: 'u-pg-1' }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `INSERT INTO users (id, name, email) VALUES ('u-pg-1', 'PG User', 'pg1@test.local')`
          );
        }
      );

      // Start active fenced transaction on Server A, hold FOR UPDATE lock, and race Server B transfer
      let transferFinishedBeforeCommit = false;
      const txA = withPostgresFencedTransaction(
        poolA,
        { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-pg-a-1' },
        { operationType: 'insert', entityType: 'goal', entityId: 'g-pg-1', payload: { userId: 'u-pg-1' }, schemaVersion: 1 },
        async (client) => {
          await client.query(
            `INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date)
             VALUES ('g-pg-1', 'u-pg-1', 'PG Goal 1', 'problems', 10, '2026-12-01', '2026-12-31')`
          );
          await new Promise((r) => setTimeout(r, 250));
          expect(transferFinishedBeforeCommit).toBe(false);
        }
      );

      // Give txA 40ms to acquire FOR UPDATE lock, then start Server B transfer
      await new Promise((r) => setTimeout(r, 40));
      const xferB = transferPostgresOwnership(poolB, 'codepulse', 'codepulse1', 1, 60_000, 'tok-pg-b-2').then((res) => {
        transferFinishedBeforeCommit = true;
        return res;
      });

      const [, leaseB] = await Promise.all([txA, xferB]);
      expect(leaseB.leadershipEpoch).toBe(2);

      // Now Server A is stale (Epoch 1) -> MUST be rejected with FENCED_WRITE_REJECTED
      await expect(
        withPostgresFencedTransaction(
          poolA,
          { nodeId: 'codepulse', leadershipEpoch: 1, fencingToken: 'tok-pg-a-1' },
          { operationType: 'insert', entityType: 'goal', entityId: 'g-pg-stale', payload: { userId: 'u-pg-1' }, schemaVersion: 1 },
          async (client) => {
            await client.query(
              `INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date)
               VALUES ('g-pg-stale', 'u-pg-1', 'Stale', 'problems', 1, '2026-12-01', '2026-12-31')`
            );
          }
        )
      ).rejects.toThrow('FENCED_WRITE_REJECTED');

      const staleCheck = await poolB.query(`SELECT id FROM goals WHERE id = 'g-pg-stale'`);
      expect(staleCheck.rowCount).toBe(0);
    } finally {
      await poolA.end();
      await poolB.end();
    }
  }, 60_000);

  it('3. Preserves state across reconnect and runs migrate-sqlite-to-postgres.mjs idempotently', async () => {
    // Disconnect and reconnect adapter
    await postgresAdapter.disconnect();
    postgresAdapter.connect(databaseUrl);

    const ownAfterReconnect = await postgresAdapter.query<{ holder_node_id: string; leadership_epoch: string }>(
      'SELECT holder_node_id, leadership_epoch FROM ownership_state WHERE id = 1'
    );
    expect(ownAfterReconnect.rows[0].holder_node_id).toBe('codepulse1');
    expect(Number(ownAfterReconnect.rows[0].leadership_epoch)).toBe(2);

    // Create disposable SQLite DB with sample data
    const sqlitePath = path.join(dataDir, 'disposable-source.sqlite');
    closeDb();
    process.env.DATABASE_PATH = sqlitePath;
    initializeDatabase();
    const sdb = getDb();
    sdb.prepare(`INSERT INTO users (id, name, email, created_at, updated_at) VALUES ('u-mig-1', 'Mig User', 'mig1@test.local', datetime('now'), datetime('now'))`).run();
    sdb.prepare(`INSERT INTO goals (id, user_id, title, goal_type, target, start_date, end_date, status, created_at, updated_at) VALUES ('g-mig-1', 'u-mig-1', 'Mig Goal', 'problems', 20, '2026-12-01', '2026-12-31', 'active', datetime('now'), datetime('now'))`).run();
    closeDb();

    const scriptPath = path.resolve(import.meta.dirname, '../../scripts/migrate-sqlite-to-postgres.mjs');
    const { stdout } = await execFileAsync(process.execPath, [scriptPath], {
      env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: databaseUrl }
    });
    const report = JSON.parse(stdout);
    expect(report.ok).toBe(true);
    const usersEntry = report.report.find((r: any) => r.table === 'users');
    expect(usersEntry.status).toBe('verified');

    // Run a second time to verify restart-safe idempotency
    const { stdout: stdout2 } = await execFileAsync(process.execPath, [scriptPath], {
      env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: databaseUrl }
    });
    expect(JSON.parse(stdout2).ok).toBe(true);
  }, 90_000);
});
