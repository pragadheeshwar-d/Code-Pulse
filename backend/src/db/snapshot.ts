import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { computeDatabaseStateChecksum } from './replication.js';

export interface SnapshotMetadata {
  schemaVersion: number;
  leadershipEpoch: number;
  appliedSequence: number;
  stateChecksum: string;
  createdAt: string;
  sha256: string;
}

export function getRecoveryMarkerPath(targetPath: string): string {
  return `${targetPath}.recovery.json`;
}

export function hasIncompleteRecoveryMarker(targetPath: string): boolean {
  if (!targetPath || targetPath === ':memory:') return false;
  return existsSync(getRecoveryMarkerPath(targetPath));
}

export async function createSqliteSnapshot(
  sourcePath: string,
  destinationPath: string,
  metadataPath: string
): Promise<SnapshotMetadata> {
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    const tempDb = `${destinationPath}.tmp`;
    const tempMetadata = `${metadataPath}.tmp`;
    await unlink(tempDb).catch(() => {});
    if (typeof (source as any).serialize === 'function') {
      const image = (source as any).serialize() as Uint8Array;
      await writeFile(tempDb, image, { flag: 'w' });
    } else {
      const escapedTemp = tempDb.replace(/'/g, "''");
      source.exec(`VACUUM INTO '${escapedTemp}'`);
    }
    const image = await readFile(tempDb);
    const hash = createHash('sha256').update(image).digest('hex');
    const row = source
      .prepare('SELECT * FROM replication_state WHERE id = 1')
      .get() as any;
    const effectiveSequence = Math.max(Number(row?.applied_sequence || 0), Number(row?.next_sequence || 1) - 1);
    const metadata: SnapshotMetadata = {
      schemaVersion: Number(row?.schema_version || 1),
      leadershipEpoch: Number(row?.leadership_epoch || 0),
      appliedSequence: effectiveSequence,
      stateChecksum: computeDatabaseStateChecksum(source),
      createdAt: new Date().toISOString(),
      sha256: hash
    };
    await writeFile(tempMetadata, JSON.stringify(metadata, null, 2), 'utf8');
    await rename(tempDb, destinationPath);
    await rename(tempMetadata, metadataPath);
    return metadata;
  } finally {
    source.close();
  }
}

export async function verifySqliteSnapshot(snapshotPath: string, metadataPath: string): Promise<SnapshotMetadata> {
  const [image, metadataText] = await Promise.all([readFile(snapshotPath), readFile(metadataPath, 'utf8')]);
  const metadata = JSON.parse(metadataText) as SnapshotMetadata;
  const actual = createHash('sha256').update(image).digest('hex');
  if (actual !== metadata.sha256) throw new Error('SNAPSHOT_CHECKSUM_MISMATCH');
  const db = new DatabaseSync(snapshotPath, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').get() as any;
    if (integrity?.integrity_check !== 'ok') throw new Error('SNAPSHOT_INTEGRITY_FAILED');
  } finally {
    db.close();
  }
  return metadata;
}

export async function restoreSqliteSnapshot(
  snapshotPath: string,
  metadataPath: string,
  targetPath: string
): Promise<SnapshotMetadata> {
  const markerPath = getRecoveryMarkerPath(targetPath);
  const marker = { snapshotPath, metadataPath, targetPath, startedAt: new Date().toISOString() };
  await writeFile(markerPath, JSON.stringify(marker), 'utf8');
  try {
    const metadata = await verifySqliteSnapshot(snapshotPath, metadataPath);
    if (existsSync(targetPath)) {
      const existing = new DatabaseSync(targetPath, { readOnly: true });
      try {
        const row = existing
          .prepare('SELECT * FROM replication_state WHERE id = 1')
          .get() as any;
        const localEpoch = Number(row?.leadership_epoch || 0);
        const localSeq = Math.max(Number(row?.applied_sequence || 0), Number(row?.next_sequence || 1) - 1);
        const snapEpoch = Number(metadata.leadershipEpoch || 0);
        const snapSeq = Number(metadata.appliedSequence || 0);
        if (snapEpoch < localEpoch || (snapEpoch === localEpoch && snapSeq < localSeq)) {
          throw new Error('SNAPSHOT_STALE_REJECTED');
        }
      } catch (err: any) {
        if (err?.message === 'SNAPSHOT_STALE_REJECTED') throw err;
        // If existing DB has no replication_state table yet, allow restore
      } finally {
        existing.close();
      }
    }

    const image = await readFile(snapshotPath);
    const tempTarget = `${targetPath}.restore.tmp`;
    await writeFile(tempTarget, image, { flag: 'w' });
    await rename(tempTarget, targetPath);
    await unlink(markerPath);
    return metadata;
  } catch (error) {
    // The marker intentionally remains so startup/recovery tooling can detect
    // an interrupted restore and refuse promotion until it is resolved.
    throw error;
  }
}
