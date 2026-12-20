#!/usr/bin/env node
/**
 * Idempotent transactional repair script to remap any user_problems or contest_results
 * that pointed to duplicate SQLite problem/contest IDs onto the canonical Neon IDs.
 *
 * Usage:
 *   SQLITE_SOURCE_PATH=<backup.sqlite> DATABASE_URL=<postgres_url> node scripts/repair-duplicate-fk-mappings.mjs [--apply]
 */
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('../backend/node_modules/pg/lib/index.js');

const apply = process.argv.includes('--apply');
const sqlitePath = process.env.SQLITE_SOURCE_PATH;
const pgUrl = process.env.DATABASE_URL;
if (!sqlitePath || !pgUrl) {
  console.error('Missing SQLITE_SOURCE_PATH or DATABASE_URL');
  process.exit(1);
}

const snap = new DatabaseSync(sqlitePath, { readOnly: true });
const pool = new Pool({ connectionString: pgUrl });

async function insertMatchingCols(client, table, rows) {
  if (rows.length === 0) return 0;
  const colInfo = await client.query(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
    [table]
  );
  const colTypeMap = new Map(colInfo.rows.map((r) => [r.column_name, r.data_type]));
  const cols = Object.keys(rows[0]).filter((c) => colTypeMap.has(c));
  const quotedCols = cols.map((c) => `"${c}"`).join(', ');
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  let inserted = 0;
  for (const r of rows) {
    const vals = cols.map((c) => {
      const v = r[c];
      if (v === null || v === undefined) return null;
      if (colTypeMap.get(c) === 'boolean') return Boolean(v === true || v === 1 || v === '1' || v === 'true');
      return v;
    });
    const res = await client.query(
      `INSERT INTO "${table}" (${quotedCols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
      vals
    );
    inserted += res.rowCount ?? 0;
  }
  return inserted;
}

try {
  const pgProbs = (await pool.query('SELECT id, platform, slug FROM problems')).rows;
  const pgProbIdSet = new Set(pgProbs.map((r) => r.id));
  const pgBySlug = new Map(pgProbs.filter((r) => r.slug).map((r) => [`${r.platform}:${r.slug}`, r.id]));
  const sqlProbs = snap.prepare('SELECT id, platform, slug FROM problems').all();
  const probRemap = new Map();
  for (const sp of sqlProbs) {
    if (!pgProbIdSet.has(sp.id) && sp.slug && pgBySlug.has(`${sp.platform}:${sp.slug}`)) {
      probRemap.set(sp.id, pgBySlug.get(`${sp.platform}:${sp.slug}`));
    }
  }

  const sqlUp = snap.prepare('SELECT * FROM user_problems').all();
  const upToInsert = sqlUp
    .filter((r) => probRemap.has(r.problem_id))
    .map((r) => ({ ...r, problem_id: probRemap.get(r.problem_id) }));

  const pgContests = (await pool.query('SELECT id, platform, title FROM contests')).rows;
  const pgContestIdSet = new Set(pgContests.map((r) => r.id));
  const pgByTitle = new Map(pgContests.filter((r) => r.title).map((r) => [`${r.platform}:${r.title}`, r.id]));
  const sqlContests = snap.prepare('SELECT * FROM contests').all();
  const contestRemap = new Map();
  for (const sc of sqlContests) {
    const t = sc.title || sc.name;
    if (!pgContestIdSet.has(sc.id) && t && pgByTitle.has(`${sc.platform}:${t}`)) {
      contestRemap.set(sc.id, pgByTitle.get(`${sc.platform}:${t}`));
    }
  }

  const sqlCr = snap.prepare('SELECT * FROM contest_results').all();
  const crToInsert = sqlCr
    .filter((r) => r.contest_id && contestRemap.has(r.contest_id))
    .map((r) => ({ ...r, contest_id: contestRemap.get(r.contest_id) }));

  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', remappableUserProblems: upToInsert.length, remappableContestResults: crToInsert.length }));

  if (apply) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const upInserted = await insertMatchingCols(client, 'user_problems', upToInsert);
      const crInserted = await insertMatchingCols(client, 'contest_results', crToInsert);
      await client.query('COMMIT');
      console.log(JSON.stringify({ status: 'REPAIR_APPLIED_OK', upInserted, crInserted }));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
} finally {
  snap.close();
  await pool.end();
}
