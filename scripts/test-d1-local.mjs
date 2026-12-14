import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const wranglerExec = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const args = [
  'd1', 'execute', 'codepulse-local', '--local',
  '--config', 'wrangler.local.jsonc', '--file', 'scripts/local-d1-replication-smoke.sql'
];

execFileSync(process.execPath, [wranglerExec, ...args], { stdio: 'inherit', windowsHide: true });

const queryArgs = [
  'd1', 'execute', 'codepulse-local', '--local',
  '--config', 'wrangler.local.jsonc', '--command',
  "SELECT name FROM sqlite_master WHERE name IN ('replication_outbox','replication_state','ownership_state') ORDER BY name"
];
execFileSync(process.execPath, [wranglerExec, ...queryArgs], { stdio: 'inherit', windowsHide: true });
