#!/usr/bin/env node
/**
 * CodePulse Online SQLite Backup & Verification Script
 *
 * Usage:
 *   node scripts/backup-sqlite.mjs --db <source.sqlite> --out <backup-dir>
 *
 * Uses SQLite VACUUM INTO for a consistent, non-blocking online snapshot
 * even while WAL mode readers/writers are active, then verifies PRAGMA integrity_check.
 */

import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const getArg = (flag) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
};

const sourceDb = path.resolve(
  process.cwd(),
  getArg('--db') || process.env.DATABASE_PATH || 'backend/data/codetrack.sqlite'
);
const outDir = path.resolve(process.cwd(), getArg('--out') || 'backups');
const keepCount = Number(getArg('--keep') || 14);

if (!fs.existsSync(sourceDb)) {
  console.error(`[Backup] Source database not found: ${sourceDb}`);
  process.exit(1);
}

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupFile = path.join(outDir, `codetrack-${stamp}.sqlite`);

const db = new DatabaseSync(sourceDb);
try {
  db.exec('PRAGMA busy_timeout = 10000;');
  // Escape single quotes in file path for VACUUM INTO
  const escaped = backupFile.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  console.log(`[Backup] Created online snapshot: ${backupFile}`);
} finally {
  db.close();
}

// Verify backup integrity
const verifyDb = new DatabaseSync(backupFile, { readOnly: true });
try {
  const integrity = verifyDb.prepare('PRAGMA integrity_check;').get();
  if (!integrity || integrity.integrity_check !== 'ok') {
    throw new Error(`Backup integrity check failed: ${JSON.stringify(integrity)}`);
  }
  console.log('[Backup] Integrity check: OK');
} finally {
  verifyDb.close();
}

// Prune old backups beyond retention limit
const backups = fs
  .readdirSync(outDir)
  .filter((f) => f.startsWith('codetrack-') && f.endsWith('.sqlite'))
  .sort()
  .reverse();

for (const old of backups.slice(keepCount)) {
  fs.unlinkSync(path.join(outDir, old));
  console.log(`[Backup] Pruned old backup: ${old}`);
}
