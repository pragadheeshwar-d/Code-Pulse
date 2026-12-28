import { createHash } from 'node:crypto';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { POSTGRES_MIGRATIONS } from '../postgres-schema.js';
import { recordDbQueryMetric } from '../../utils/runtimeMetrics.js';

const MIGRATION_LOCK_KEY = 84729103;

export class PostgresDatabaseAdapter {
  private pool: Pool | null = null;

  public connect(connectionString = process.env.DATABASE_URL): Pool {
    if (this.pool) return this.pool;
    if (!connectionString) {
      throw new Error('DATABASE_URL_REQUIRED');
    }
    const useSsl =
      process.env.PG_SSL === 'true' ||
      (process.env.PG_SSL !== 'false' &&
        (/sslmode=require/i.test(connectionString) || /\.neon\.tech/i.test(connectionString)));

    this.pool = new Pool({
      connectionString,
      max: Math.max(1, Number(process.env.PG_POOL_MAX || 10)),
      idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || 30_000),
      connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 10_000),
      statement_timeout: Number(process.env.PG_STATEMENT_TIMEOUT_MS || 10_000),
      ssl: useSsl ? { rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined
    });
    this.pool.on('error', (err) => {
      console.error('[PostgresPool] Unexpected idle client error:', err.message);
    });
    return this.pool;
  }

  public async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  public isConnected(): boolean {
    return this.pool !== null;
  }

  public getPool(): Pool {
    return this.pool ?? this.connect();
  }

  public async query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    const startNs = process.hrtime.bigint();
    try {
      const res = await this.getPool().query<T>(sql, params);
      recordDbQueryMetric(sql, Number(process.hrtime.bigint() - startNs) / 1e6, true);
      return res;
    } catch (err) {
      recordDbQueryMetric(sql, Number(process.hrtime.bigint() - startNs) / 1e6, false);
      throw err;
    }
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // preserve original error
      }
      throw error;
    } finally {
      client.release();
    }
  }

  public async healthCheck(): Promise<{ ok: boolean; mode: string; detail?: string }> {
    if (!process.env.DATABASE_URL && !this.pool) {
      return { ok: false, mode: 'postgres', detail: 'DATABASE_URL not configured' };
    }
    try {
      await this.getPool().query('SELECT 1');
      return { ok: true, mode: 'postgres' };
    } catch (err: any) {
      return { ok: false, mode: 'postgres', detail: err?.message || 'Connection failed' };
    }
  }

  public async verifyRequiredSchema(): Promise<{ ok: boolean; missingTables: string[] }> {
    const requiredTables = [
      'users',
      'platform_accounts',
      'sync_jobs',
      'user',
      'session',
      'account',
      'verification'
    ];
    const res = await this.getPool().query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [requiredTables]
    );
    const present = new Set(res.rows.map((r) => r.table_name));
    const missingTables = requiredTables.filter((t) => !present.has(t));
    return { ok: missingTables.length === 0, missingTables };
  }

  public async runMigrations(): Promise<{ applied: string[] }> {
    const client = await this.getPool().connect();
    const applied: string[] = [];
    try {
      await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          checksum TEXT
        )
      `);
      await client.query(`ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT`);

      for (const migration of POSTGRES_MIGRATIONS) {
        const checksum = createHash('sha256').update(migration.sql).digest('hex').slice(0, 16);
        const existing = await client.query<{ version: string; checksum: string | null }>(
          'SELECT version, checksum FROM schema_migrations WHERE version = $1',
          [migration.version]
        );
        if (existing.rowCount && existing.rowCount > 0) {
          if (!existing.rows[0].checksum) {
            await client.query('UPDATE schema_migrations SET checksum = $2 WHERE version = $1', [
              migration.version,
              checksum
            ]);
          }
          continue;
        }

        await client.query('BEGIN');
        try {
          await client.query(migration.sql);
          await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
            migration.version,
            checksum
          ]);
          await client.query('COMMIT');
          applied.push(migration.version);
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }
      return { applied };
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
      } catch {
        // ignore unlock error
      }
      client.release();
    }
  }
}

export const postgresAdapter = new PostgresDatabaseAdapter();
