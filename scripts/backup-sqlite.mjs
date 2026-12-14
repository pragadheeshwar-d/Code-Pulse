import { DatabaseSync } from 'node:sqlite';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const sourcePath = process.argv[2] || process.env.DATABASE_PATH || 'data/codetrack.sqlite';
const backupDir = process.argv[3] || 'database/backups';
if (sourcePath === ':memory:') throw new Error('A persistent database path is required');
await mkdir(backupDir, { recursive: true });
const db = new DatabaseSync(sourcePath, { readOnly: true });
try {
  const image = db.serialize();
  const state = db.prepare("SELECT schema_version, applied_sequence FROM replication_state WHERE id = 1").get() || { schema_version: 1, applied_sequence: 0 };
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `codepulse-${stamp}.sqlite`);
  const metadataPath = `${backupPath}.json`;
  const metadata = { schemaVersion: Number(state.schema_version), appliedSequence: Number(state.applied_sequence), createdAt: new Date().toISOString(), sha256: crypto.createHash('sha256').update(image).digest('hex') };
  await writeFile(backupPath, image, { flag: 'wx' });
  await writeFile(metadataPath, JSON.stringify(metadata, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ backupPath, metadataPath, schemaVersion: metadata.schemaVersion, appliedSequence: metadata.appliedSequence }));
} finally { db.close(); }
