import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function walkTs(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === 'dist') continue;
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkTs(p));
    else if (ent.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

const rows = [];
const pattern = /\.run\(|\.exec\(|\.batch\(/;
for (const file of walkTs('backend/src')) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (pattern.test(line)) {
      rows.push(`${file.replaceAll('\\', '/')}:${idx + 1}:${line.trim()}`);
    }
  });
}

const infrastructure = new Set([
  'backend/src/db/replication.ts',
  'backend/src/db/ownership.ts',
  'backend/src/db/schema.ts',
  'backend/src/db/database.ts',
  'backend/src/db/adapter/sqlite.adapter.ts',
  'backend/src/db/replication-receiver.ts'
]);
const direct = rows.filter((row) => {
  const file = row.split(':', 1)[0].replaceAll('\\', '/');
  return !infrastructure.has(file);
});
console.log(JSON.stringify({ scannedCalls: rows.length, nonInfrastructureCalls: direct.length, infrastructureFiles: [...infrastructure] }, null, 2));
if (process.argv.includes('--fail-on-direct') && direct.length > 0) process.exitCode = 2;
