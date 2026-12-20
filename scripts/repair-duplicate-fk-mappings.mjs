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
      for (const r of upToInsert) {
        await client.query(
          `INSERT INTO user_problems (id, user_id, problem_id, status, solved_at, attempts, runtime_ms, memory_kb, language, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
          [r.id, r.user_id, r.problem_id, r.status || 'solved', r.solved_at || null, r.attempts ?? 1, r.runtime_ms ?? null, r.memory_kb ?? null, r.language ?? null, r.updated_at || new Date().toISOString()]
        );
      }
      for (const r of crToInsert) {
        await client.query(
          `INSERT INTO contest_results (id, user_id, platform, contest_id, rank, score, rating_before, rating_after, rating_delta, problems_solved, total_problems, participated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT DO NOTHING`,
          [r.id, r.user_id, r.platform, r.contest_id, r.rank ?? null, r.score ?? null, r.rating_before ?? null, r.rating_after ?? null, r.rating_delta ?? null, r.problems_solved ?? 0, r.total_problems ?? null, r.participated_at || new Date().toISOString()]
        );
      }
      await client.query('COMMIT');
      console.log('REPAIR_APPLIED_OK');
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
