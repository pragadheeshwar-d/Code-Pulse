#!/usr/bin/env node
/**
 * CodePulse D1-to-SQLite Migration & Validation Script
 *
 * Usage:
 *   node scripts/migrate-d1-to-sqlite.mjs --source <d1-export.sql> --target <target.sqlite>
 *   node scripts/migrate-d1-to-sqlite.mjs --validate-only --target <target.sqlite>
 *
 * Safety:
 * - Never touches Cloudflare D1 or production databases.
 * - Imports into target SQLite inside an atomic transaction.
 * - Verifies PRAGMA integrity_check, PRAGMA foreign_key_check, and row counts.
 */

import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const getArg = (flag) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
};

const sourceSqlPath = getArg('--source');
const targetDbPath = getArg('--target') || process.env.DATABASE_PATH || path.resolve(process.cwd(), 'data/codetrack.sqlite');
const validateOnly = args.includes('--validate-only');

const CORE_TABLES = [
  'users',
  'user_settings',
  'user',
  'session',
  'account',
  'verification',
  'platform_accounts',
  'verification_challenges',
  'verification_audit_events',
  'problems',
  'user_problems',
  'stat_snapshots',
  'activity_records',
  'goals',
  'contests',
  'contest_results',
  'sync_logs',
  'platform_topics',
  'practice_platforms',
  'practice_topics',
  'practice_patterns',
  'practice_problems',
  'practice_collections',
  'practice_collection_problems',
  'user_practice_progress',
  'user_recommendation_history',
  'user_learning_preferences',
  'catalog_sync_state',
  'catalog_sync_logs',
  'problem_patterns',
  'problem_companies'
];

function validateDatabase(db) {
  const integrity = db.prepare('PRAGMA integrity_check;').get();
  if (!integrity || integrity.integrity_check !== 'ok') {
    throw new Error(`SQLite integrity_check failed: ${JSON.stringify(integrity)}`);
  }

  const fkViolations = db.prepare('PRAGMA foreign_key_check;').all();
  if (fkViolations.length > 0) {
    throw new Error(`Foreign key violations detected (${fkViolations.length}): ${JSON.stringify(fkViolations.slice(0, 5))}`);
  }

  const counts = {};
  for (const table of CORE_TABLES) {
    try {
      const row = db.prepare(`SELECT COUNT(*) as cnt FROM "${table}"`).get();
      counts[table] = Number(row?.cnt || 0);
    } catch {
      counts[table] = -1;
    }
  }

  return { integrity: 'ok', fkViolations: 0, counts };
}

function main() {
  if (!validateOnly && !sourceSqlPath) {
    console.error('Error: Provide --source <d1-export.sql> or --validate-only');
    process.exit(1);
  }

  const resolvedTarget = path.resolve(process.cwd(), targetDbPath);
  const parentDir = path.dirname(resolvedTarget);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  const db = new DatabaseSync(resolvedTarget);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 10000;');

  try {
    if (!validateOnly && sourceSqlPath) {
      const resolvedSource = path.resolve(process.cwd(), sourceSqlPath);
      if (!fs.existsSync(resolvedSource)) {
        throw new Error(`Source SQL file not found: ${resolvedSource}`);
      }

      const sql = fs.readFileSync(resolvedSource, 'utf-8');
      // Strip D1-specific pragma lines if present; keep transactional safety
      const cleanedSql = sql
        .split('\n')
        .filter((line) => !/^\s*PRAGMA\s+defer_foreign_keys/i.test(line))
        .join('\n');

      console.log(`[MigrateD1] Importing ${resolvedSource} into ${resolvedTarget}...`);
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(cleanedSql);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      } finally {
        db.exec('PRAGMA foreign_keys = ON;');
      }
      console.log('[MigrateD1] SQL import committed.');
    }

    const report = validateDatabase(db);
    console.log('[MigrateD1] Validation passed:', JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
}

main();
