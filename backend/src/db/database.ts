import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  if (process.env.DATABASE_PATH) {
    const customPath = path.resolve(process.cwd(), process.env.DATABASE_PATH);
    if (fs.existsSync(customPath)) {
      return customPath;
    }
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
  if (!dbInstance) {
    const dbPath = process.env.DATABASE_PATH || getDbPath();
    dbInstance = new DatabaseSync(dbPath);
    // Enable WAL mode, foreign keys, and busy timeout for concurrency
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA busy_timeout = 10000;');
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
