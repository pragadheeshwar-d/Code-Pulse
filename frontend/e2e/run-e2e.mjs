import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const frontendDir = path.resolve(import.meta.dirname, '..');
const rootDir = path.resolve(frontendDir, '..');
const backendDir = path.join(rootDir, 'backend');

const { default: EmbeddedPostgres } = await import(
  pathToFileURL(path.join(backendDir, 'node_modules/embedded-postgres/dist/index.js')).href
);

function waitForHttp(url, timeoutMs = 60_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve(res.statusCode);
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout waiting for ${url} (last status ${res.statusCode})`));
        } else {
          setTimeout(tick, 250);
        }
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout waiting for ${url}`));
        } else {
          setTimeout(tick, 250);
        }
      });
    };
    tick();
  });
}

async function main() {
  const pgPort = 18400 + Math.floor(Math.random() * 400);
  const backendPort = 5055;
  const frontendPort = 5175;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepulse-e2e-pg-'));
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'password',
    port: pgPort,
    persistent: false
  });

  let backendProc = null;
  let frontendProc = null;
  let exitCode = 1;

  try {
    console.log(`[E2E] Starting isolated embedded PostgreSQL on port ${pgPort}...`);
    await pg.initialise();
    await pg.start();
    const dbUrl = `postgresql://postgres:password@127.0.0.1:${pgPort}/postgres`;

    console.log(`[E2E] Starting isolated backend on port ${backendPort}...`);
    backendProc = spawn('node', [path.join(backendDir, 'dist/server.js')], {
      cwd: backendDir,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        VITEST: 'true',
        PORT: String(backendPort),
        HOST: '127.0.0.1',
        DB_DIALECT: 'postgres',
        DATABASE_URL: dbUrl,
        FRONTEND_URL: `http://127.0.0.1:${frontendPort}`,
        CORS_ORIGIN: `http://127.0.0.1:${frontendPort}`,
        BACKEND_URL: `http://127.0.0.1:${backendPort}`,
        BETTER_AUTH_URL: `http://127.0.0.1:${backendPort}`,
        BETTER_AUTH_SECRET: 'e2e_better_auth_secret_min_32_chars_ok',
        JWT_SECRET: 'e2e_jwt_secret_min_32_chars_ok_1234',
        ENABLE_AUTO_SYNC: 'false',
        SYNC_COOLDOWN_HOURS: '6',
        MAX_USER_SYNCS_PER_DAY: '4'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    backendProc.stdout.on('data', (d) => process.stdout.write(`[BE] ${d}`));
    backendProc.stderr.on('data', (d) => process.stderr.write(`[BE-ERR] ${d}`));

    await waitForHttp(`http://127.0.0.1:${backendPort}/health/ready`, 90_000);
    console.log(`[E2E] Backend ready!`);

    console.log(`[E2E] Starting Vite frontend on port ${frontendPort}...`);
    frontendProc = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['vite', '--port', String(frontendPort), '--host', '127.0.0.1', '--strictPort'],
      {
        cwd: frontendDir,
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          VITE_PROXY_TARGET: `http://127.0.0.1:${backendPort}`
        },
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );
    frontendProc.stdout.on('data', (d) => process.stdout.write(`[FE] ${d}`));
    frontendProc.stderr.on('data', (d) => process.stderr.write(`[FE-ERR] ${d}`));

    await waitForHttp(`http://127.0.0.1:${frontendPort}/`, 60_000);
    console.log(`[E2E] Frontend ready! Running Playwright suite...`);

    exitCode = await new Promise((resolve) => {
      const pw = spawn(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['playwright', 'test', ...process.argv.slice(2)],
        {
          cwd: frontendDir,
          shell: process.platform === 'win32',
          env: {
            ...process.env,
            E2E_BASE_URL: `http://127.0.0.1:${frontendPort}`,
            E2E_API_URL: `http://127.0.0.1:${backendPort}`,
            E2E_DATABASE_URL: dbUrl
          },
          stdio: 'inherit'
        }
      );
      pw.on('exit', (code) => resolve(code ?? 1));
    });
  } finally {
    if (frontendProc) {
      try { frontendProc.kill('SIGTERM'); } catch {}
    }
    if (backendProc) {
      try { backendProc.kill('SIGTERM'); } catch {}
    }
    await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error('[E2E-FATAL]', err);
  process.exit(1);
});
