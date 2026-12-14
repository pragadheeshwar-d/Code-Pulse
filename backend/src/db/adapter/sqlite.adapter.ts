import type { DatabaseSync } from 'node:sqlite';
import { closeDb, getDb } from '../database.js';
import { initializeDatabase } from '../schema.js';
import type { DatabaseAdapter } from './types.js';

export class SQLiteDatabaseAdapter implements DatabaseAdapter {
  connect(): void {
    getDb();
  }

  disconnect(): void {
    closeDb();
  }

  query<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
    return getDb().prepare(sql).all(...(params as any[])) as T[];
  }

  transaction<T>(work: (db: DatabaseSync) => T): T {
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    }
  }

  healthCheck(): { ok: boolean; mode: string } {
    try {
      getDb().prepare('SELECT 1 AS ok').get();
      return { ok: true, mode: process.env.TURSO_DATABASE_URL ? 'turso-libsql' : 'sqlite-local' };
    } catch {
      return { ok: false, mode: 'unavailable' };
    }
  }

  runMigrations(): void {
    initializeDatabase();
  }
}

export const sqliteAdapter = new SQLiteDatabaseAdapter();
