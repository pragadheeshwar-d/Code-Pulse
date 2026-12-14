import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createSqliteSnapshot, restoreSqliteSnapshot, verifySqliteSnapshot } from '../src/db/snapshot.js';

describe('SQLite snapshot and recovery', () => {
  const dirs: string[] = [];
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  it('creates a checksummed serialized image and restores it atomically', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'codepulse-snapshot-'));
    dirs.push(dir);
    const sourcePath = join(dir, 'source.sqlite');
    const snapshotPath = join(dir, 'snapshot.sqlite');
    const metadataPath = join(dir, 'snapshot.json');
    const targetPath = join(dir, 'restored.sqlite');
    const db = new DatabaseSync(sourcePath);
    db.exec('CREATE TABLE replication_state (id INTEGER PRIMARY KEY, schema_version INTEGER, applied_sequence INTEGER); INSERT INTO replication_state VALUES (1, 1, 4); CREATE TABLE data (id TEXT PRIMARY KEY, value TEXT); INSERT INTO data VALUES (\'one\', \'ok\')');
    db.close();
    const metadata = await createSqliteSnapshot(sourcePath, snapshotPath, metadataPath);
    expect(metadata.appliedSequence).toBe(4);
    await verifySqliteSnapshot(snapshotPath, metadataPath);
    await restoreSqliteSnapshot(snapshotPath, metadataPath, targetPath);
    const restored = new DatabaseSync(targetPath, { readOnly: true });
    expect(restored.prepare('SELECT value FROM data WHERE id = ?').get('one')).toEqual({ value: 'ok' });
    restored.close();
  });
});
