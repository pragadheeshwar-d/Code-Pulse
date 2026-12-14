#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Pool } = require('../backend/node_modules/pg/lib/index.js');

const TABLES_IN_FK_ORDER = [
  'users',
  'user',
  'user_settings',
  'user_notification_preferences',
  'user_education',
  'user_social_links',
  'platform_accounts',
  'goals',
  'sync_logs',
  'stat_snapshots',
  'leaderboard_scores',
  'leaderboard_follows',
  'leaderboard_preferences'
];

function rowChecksum(rows) {
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

async function main() {
  const sqlitePath = process.env.SQLITE_SOURCE_PATH || process.env.DATABASE_PATH;
  const pgUrl = process.env.DATABASE_URL;
  if (!sqlitePath || !pgUrl) {
    console.error('Usage: SQLITE_SOURCE_PATH=<path> DATABASE_URL=<postgres_url> node scripts/migrate-sqlite-to-postgres.mjs');
    process.exit(1);
  }

  // 1. Create consistent read-only snapshot of SQLite source without modifying original
  const snapPath = path.join(os.tmpdir(), `codepulse-pg-mig-${Date.now()}.sqlite`);
  const src = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    src.exec(`VACUUM INTO '${snapPath.replace(/'/g, "''")}'`);
  } finally {
    src.close();
  }

  const snap = new DatabaseSync(snapPath, { readOnly: true });
  const pool = new Pool({ connectionString: pgUrl });
  const report = [];

  try {
    for (const table of TABLES_IN_FK_ORDER) {
      let rows = [];
      try {
        rows = snap.prepare(`SELECT * FROM "${table}"`).all();
      } catch {
        report.push({ table, status: 'skipped_missing_in_source', sqliteCount: 0, pgCount: 0 });
        continue;
      }

      if (rows.length > 0) {
        const pgColsRes = await pool.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
          [table]
        );
        const pgColSet = new Set(pgColsRes.rows.map((r) => r.column_name));
        const cols = Object.keys(rows[0]).filter((c) => pgColSet.has(c));
        const synthId = pgColSet.has('id') && !cols.includes('id') && cols.includes('user_id');
        const insertCols = synthId ? ['id', ...cols] : cols;
        const quotedCols = insertCols.map((c) => `"${c}"`).join(', ');
        const placeholders = insertCols.map((_, i) => `$${i + 1}`).join(', ');
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          for (const row of rows) {
            const values = synthId ? [`row_${row.user_id}`, ...cols.map((c) => row[c])] : cols.map((c) => row[c]);
            await client.query(
              `INSERT INTO "${table}" (${quotedCols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
              values
            );
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      }

      const pgRes = await pool.query(`SELECT COUNT(*)::int AS count FROM "${table}"`);
      const pgCount = pgRes.rows[0]?.count ?? 0;
      report.push({
        table,
        status: pgCount >= rows.length ? 'verified' : 'mismatch',
        sqliteCount: rows.length,
        pgCount,
        sourceChecksum: rowChecksum(rows)
      });
    }

    console.log(JSON.stringify({ ok: true, migratedAt: new Date().toISOString(), report }, null, 2));
  } finally {
    snap.close();
    await pool.end();
    fs.rmSync(snapPath, { force: true });
  }
}

main().catch((err) => {
  console.error('[MigrationError]', err?.message || err);
  process.exit(1);
});
