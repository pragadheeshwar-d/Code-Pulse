import dotenv from 'dotenv';
import path from 'path';
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

import { postgresAdapter } from './db/adapter/postgres.adapter.js';
import { startAutoSyncJob, stopAutoSyncJob } from './jobs/sync.job.js';
import { setServerDraining } from './middleware/gatewayOrigin.middleware.js';
import { syncJobService } from './services/syncJob.service.js';
import { layeredCache } from './cache/layered-cache.js';
import { getSyncPolicyConfig } from './config/sync-policy.js';

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

async function bootstrap() {
  // 1. Validate environment configuration & sync policy
  getSyncPolicyConfig();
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

  // 2. Initialize PostgreSQL connectivity
  postgresAdapter.connect(databaseUrl);

  // 3. Apply authorized schema migrations (application + Better Auth)
  const { applied } = await postgresAdapter.runMigrations();
  console.log(`[DB] PostgreSQL migrations verified (newly applied: ${applied.length}).`);

  // 4 & 5. Verify application tables and Better Auth tables before initializing auth
  const schemaCheck = await postgresAdapter.verifyRequiredSchema();
  if (!schemaCheck.ok) {
    throw new Error(`MANDATORY_SCHEMA_MISSING: ${schemaCheck.missingTables.join(', ')}`);
  }

  // 6 & 7. Initialize authentication services and mount routes AFTER schema is verified
  const { createApp } = await import('./app.js');
  const app = createApp();

  // Recover any expired/orphaned sync jobs once on startup (no idle polling)
  import('./services/syncJob.service.js')
    .then(({ syncJobService }) => syncJobService.recoverExpiredJobs())
    .catch((err) => console.warn('[SyncJob] Startup recovery warning:', err?.message || err));

  // 8. Mark backend ready by listening
  const server = app.listen(PORT, HOST, () => {
    console.log(`[Server] CodePulse Backend running on http://${HOST}:${PORT} (single-instance mode)`);
    if (process.env.ENABLE_AUTO_SYNC === 'true') {
      startAutoSyncJob();
    } else {
      console.log('[AutoSync] Disabled (manual-only synchronization active).');
    }
    syncJobService.startRecoveryLoop();
    layeredCache.startCleanupLoop();
  });

  // Reverse-proxy & request timeout hardening
  server.requestTimeout = 120000;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Graceful shutdown
  let isShuttingDown = false;
  const shutdown = (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    setServerDraining(true);
    syncJobService.stopRecoveryLoop();
    layeredCache.stopCleanupLoop();
    console.log(`\n[Server] Received ${signal}. Draining and shutting down gracefully...`);
    stopAutoSyncJob();
    const forceTimer = setTimeout(() => {
      console.error('[Server] Forced exit after graceful shutdown timeout.');
      void postgresAdapter.disconnect().finally(() => process.exit(1));
    }, 10000);
    forceTimer.unref();

    server.close(() => {
      void syncJobService.drain(8000).finally(() => {
        clearTimeout(forceTimer);
        void postgresAdapter.disconnect().finally(() => {
          console.log('[Server] PostgreSQL pool closed and server terminated.');
          process.exit(0);
        });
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
