import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import { openTursoReplica, syncTursoReplica } from './turso.js';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  if (process.env.DATABASE_PATH) {
    if (process.env.DATABASE_PATH === ':memory:') {
      return ':memory:';
    }
    return path.resolve(process.cwd(), process.env.DATABASE_PATH);
  }
  // If running from repo root and backend/data/codetrack.sqlite exists, prefer it
  const backendDb = path.resolve(process.cwd(), 'backend', 'data', 'codetrack.sqlite');
  if (fs.existsSync(backendDb)) {
    return backendDb;
  }
  const dbDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  return path.join(dbDir, 'codetrack.sqlite');
}

export function getDb(): DatabaseSync {
  if (process.env.NODE_ENV === 'production' && process.env.VITEST !== 'true') {
    throw new Error(
      'SQLITE_DISABLED_IN_PRODUCTION: Authoritative SQLite fallback is disabled in production. Configure DATABASE_URL for PostgreSQL.'
    );
  }
  if (!dbInstance) {
    const dbPath = getDbPath();
    if (dbPath !== ':memory:') {
      const parentDir = path.dirname(dbPath);
      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true });
      }
    }
    if (process.env.TURSO_DATABASE_URL && dbPath !== ':memory:') {
      dbInstance = openTursoReplica(dbPath) as unknown as DatabaseSync;
      console.log(`[DB] Connected Turso libSQL embedded replica at ${dbPath}`);
    } else {
      dbInstance = new DatabaseSync(dbPath);
    }
    // Enable WAL mode, foreign keys, and busy timeout for concurrency
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA busy_timeout = 10000;');
  }
  return dbInstance;
}

export async function syncDbIfSupported(): Promise<void> {
  if (dbInstance) {
    await syncTursoReplica(dbInstance);
  }
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
