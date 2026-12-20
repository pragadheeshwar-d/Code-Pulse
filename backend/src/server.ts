import dotenv from 'dotenv';
import path from 'path';
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

import { createApp } from './app.js';
import { startAutoSyncJob, stopAutoSyncJob } from './jobs/sync.job.js';
import { postgresAdapter } from './db/adapter/postgres.adapter.js';
import { isActiveActiveMode, startOwnershipRenewalWorker } from './db/postgres-fencing.js';
import { AlternationController } from './replication/alternation-controller.js';

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

async function bootstrap() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required. SQLite fallback is disabled.');
  }
  if (databaseUrl.startsWith('file:')) {
    throw new Error('Invalid DATABASE_URL: file: SQLite URLs are not permitted. Provide a PostgreSQL connection string.');
  }
  if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error('Invalid DATABASE_URL: must start with postgresql:// or postgres://.');
  }

  // Initialize PostgreSQL connection pool and run advisory-locked migrations
  postgresAdapter.connect(databaseUrl);
  const { applied } = await postgresAdapter.runMigrations();
  console.log(`[DB] PostgreSQL migrations verified (newly applied: ${applied.length}).`);

  // Recover any expired/orphaned sync jobs once on startup (no idle polling)
  import('./services/syncJob.service.js')
    .then(({ syncJobService }) => syncJobService.recoverExpiredJobs())
    .catch((err) => console.warn('[SyncJob] Startup recovery warning:', err?.message || err));

  // Create Express App
  const app = createApp();

  // Start Server
  const server = app.listen(PORT, HOST, () => {
    console.log(`[Server] CodePulse Backend running on http://${HOST}:${PORT}`);
    const autoSyncAllowed = isActiveActiveMode()
      ? process.env.ENABLE_AUTO_SYNC === 'true'
      : process.env.ENABLE_AUTO_SYNC !== 'false';
    if (autoSyncAllowed) {
      startAutoSyncJob();
    } else {
      console.log('[AutoSync] Disabled (manual-only synchronization active).');
    }
  });

  let renewalWorker: { stop: () => void } | null = null;
  const nodeRole = (process.env.NODE_ROLE || 'primary').toLowerCase();
  const nodeId = process.env.NODE_ID || process.env.REPLICATION_NODE_ID || 'codepulse';
  const alternationController = new AlternationController({
    activePrimary: nodeId === 'codepulse1' ? 'codepulse1' : 'codepulse',
    epoch: Number(process.env.REPLICATION_LEADERSHIP_EPOCH || 1),
    allowAutomaticFailover: process.env.ALLOW_AUTOMATIC_FAILOVER === 'true'
  });
  if (!isActiveActiveMode() && nodeRole === 'primary' && process.env.DATABASE_URL && process.env.REPLICATION_FENCING_TOKEN) {
    const epoch = Number(process.env.REPLICATION_LEADERSHIP_EPOCH || 0);
    const ttlMs = Math.max(10_000, Number(process.env.OWNERSHIP_LEASE_TTL_MS || 60_000));
    const intervalMs = Math.max(5_000, Number(process.env.OWNERSHIP_RENEWAL_INTERVAL_MS || 20_000));
    renewalWorker = startOwnershipRenewalWorker({
      pool: postgresAdapter.getPool(),
      nodeId,
      epoch,
      fencingToken: process.env.REPLICATION_FENCING_TOKEN,
      ttlMs,
      intervalMs,
      jitterMs: 2_000
    });
    console.log(`[OwnershipRenewal] Primary lease renewal worker started (node=${nodeId}, epoch=${epoch}, ttlMs=${ttlMs}, intervalMs=${intervalMs}).`);
    console.log(`[Alternation] Controller initialized (activePrimary=${alternationController.getSnapshot().activePrimary}, autoFailover=${process.env.ALLOW_AUTOMATIC_FAILOVER === 'true'}).`);
  }

  // Reverse-proxy & request timeout hardening
  server.requestTimeout = 120000;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Graceful shutdown
  let isShuttingDown = false;
  const shutdown = (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
    stopAutoSyncJob();
    renewalWorker?.stop();
    const forceTimer = setTimeout(() => {
      console.error('[Server] Forced exit after graceful shutdown timeout.');
      void postgresAdapter.disconnect().finally(() => process.exit(1));
    }, 10000);
    forceTimer.unref();

    server.close(() => {
      clearTimeout(forceTimer);
      void postgresAdapter.disconnect().finally(() => {
        console.log('[Server] PostgreSQL pool closed and server terminated.');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[Process] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[Process] Uncaught exception:', err);
    shutdown('uncaughtException');
  });
}

bootstrap().catch((err: any) => {
  console.error('[FatalError] Failed to start server:', err);
  process.exit(1);
});
