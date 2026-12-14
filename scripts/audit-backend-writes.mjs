import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const output = execFileSync('rg', ['-n', '\\.run\\(|\\.exec\\(|\\.batch\\(', 'backend/src', '-g', '*.ts'], { encoding: 'utf8' });
const rows = output.trim() ? output.trim().split(/\r?\n/) : [];
const infrastructure = new Set(['backend/src/db/replication.ts', 'backend/src/db/ownership.ts', 'backend/src/db/schema.ts', 'backend/src/db/database.ts', 'backend/src/db/adapter/sqlite.adapter.ts', 'backend/src/db/replication-receiver.ts']);
const direct = rows.filter((row) => {
  const file = row.split(':', 1)[0].replaceAll('\\', '/');
  return !infrastructure.has(file);
});
console.log(JSON.stringify({ scannedCalls: rows.length, nonInfrastructureCalls: direct.length, infrastructureFiles: [...infrastructure] }, null, 2));
if (process.argv.includes('--fail-on-direct') && direct.length > 0) process.exitCode = 2;
