import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function backupMemoryDatabase(dbPath, outDir, keep = 14) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Source database not found: ${dbPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(outDir, `memory-backup-${timestamp}.sqlite`);

  const db = new DatabaseSync(dbPath);
  try {
    // Use SQLite VACUUM INTO for a consistent, standalone snapshot
    const escaped = backupFile.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    db.prepare('UPDATE raft_state SET last_backup_at = ? WHERE id = 1').run(new Date().toISOString());
  } finally {
    db.close();
  }

  const bytes = fs.readFileSync(backupFile);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(`${backupFile}.sha256`, `${sha256}  ${path.basename(backupFile)}\n`, 'utf8');

  // Prune old backups
  const files = fs
    .readdirSync(outDir)
    .filter((f) => f.startsWith('memory-backup-') && f.endsWith('.sqlite'))
    .sort()
    .reverse();

  for (const old of files.slice(keep)) {
    fs.rmSync(path.join(outDir, old), { force: true });
    fs.rmSync(path.join(outDir, `${old}.sha256`), { force: true });
  }

  return { backupFile, sha256, sizeBytes: bytes.length };
}

export function encryptBackupFile(backupFile, encryptionKeyHex) {
  const key = Buffer.from(encryptionKeyHex, 'hex');
  if (key.length !== 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = fs.readFileSync(backupFile);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encFile = `${backupFile}.enc`;
  fs.writeFileSync(encFile, Buffer.concat([iv, tag, ciphertext]));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(encFile)).digest('hex');
  fs.writeFileSync(`${encFile}.sha256`, `${sha256}  ${path.basename(encFile)}\n`, 'utf8');
  return { encFile, sha256 };
}

export function decryptBackupFile(encFile, encryptionKeyHex, outFile) {
  const key = Buffer.from(encryptionKeyHex, 'hex');
  const data = fs.readFileSync(encFile);
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const ciphertext = data.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  fs.writeFileSync(outFile, plaintext);
  return { outFile };
}

export function verifyBackupIntegrity(backupFile) {
  const shaFile = `${backupFile}.sha256`;
  if (!fs.existsSync(backupFile) || !fs.existsSync(shaFile)) {
    return { valid: false, reason: 'Missing backup or checksum file' };
  }
  const expected = fs.readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
  const actual = crypto.createHash('sha256').update(fs.readFileSync(backupFile)).digest('hex');
  if (expected !== actual) {
    return { valid: false, reason: `Checksum mismatch: expected ${expected}, got ${actual}` };
  }
  const db = new DatabaseSync(backupFile);
  try {
    const check = db.prepare('PRAGMA integrity_check').get();
    if (check.integrity_check !== 'ok') {
      return { valid: false, reason: `SQLite integrity_check failed: ${check.integrity_check}` };
    }
  } finally {
    db.close();
  }
  return { valid: true, sha256: actual };
}

export function restoreBackupDatabase(backupFile, targetDbPath) {
  const verification = verifyBackupIntegrity(backupFile);
  if (!verification.valid) {
    throw new Error(`Backup verification failed: ${verification.reason}`);
  }
  fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
  fs.copyFileSync(backupFile, targetDbPath);
  return { restoredTo: targetDbPath, sha256: verification.sha256 };
}

// CLI entrypoint
if (process.argv[1]?.endsWith('backup-memory.mjs')) {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? 'backup';
  if (cmd === 'backup') {
    const dbPath = args[1] ?? process.env.MEMORY_DB_PATH ?? './data/memory-node.sqlite';
    const outDir = args[2] ?? './data/backups';
    const res = backupMemoryDatabase(dbPath, outDir);
    console.log(JSON.stringify({ ok: true, ...res }));
  } else if (cmd === 'verify') {
    const res = verifyBackupIntegrity(args[1]);
    console.log(JSON.stringify(res));
    if (!res.valid) process.exit(1);
  } else if (cmd === 'restore') {
    const res = restoreBackupDatabase(args[1], args[2]);
    console.log(JSON.stringify({ ok: true, ...res }));
  }
}
