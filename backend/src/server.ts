import dotenv from 'dotenv';
import path from 'path';
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

import { createApp } from './app.js';
import { initializeDatabase } from './db/schema.js';
import { startAutoSyncJob, stopAutoSyncJob } from './jobs/sync.job.js';
import { closeDb } from './db/database.js';

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || '0.0.0.0';

try {
  // Initialize Database
  initializeDatabase();
  console.log('[DB] Database schema and tables initialized.');

  // Create Express App
  const app = createApp();

  // Start Server
  const server = app.listen(PORT, HOST, () => {
    console.log(`[Server] CodePulse Backend running on http://${HOST}:${PORT}`);
    // Start background auto sync job unless explicitly disabled on standby nodes
    if (process.env.ENABLE_AUTO_SYNC !== 'false') {
      startAutoSyncJob();
    } else {
      console.log('[AutoSync] Disabled via ENABLE_AUTO_SYNC=false (standby mode).');
    }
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
    console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);
    stopAutoSyncJob();
    const forceTimer = setTimeout(() => {
      console.error('[Server] Forced exit after graceful shutdown timeout.');
      closeDb();
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close(() => {
      clearTimeout(forceTimer);
      closeDb();
      console.log('[Server] Database closed and server terminated.');
      process.exit(0);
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
} catch (err: any) {
  console.error('[FatalError] Failed to start server:', err);
  process.exit(1);
}
