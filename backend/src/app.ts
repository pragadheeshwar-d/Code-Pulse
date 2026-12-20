import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/auth.js';
import apiRouter from './routes/api.routes.js';
import authRouter from './routes/auth.routes.js';
import domainRouter from './routes/domain.routes.js';
import portalRouter from './routes/portal.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { writeAdmissionMiddleware } from './middleware/write-admission.middleware.js';
import { initializeOwnershipSchema, isPromotionEligible, readOwnership } from './db/ownership.js';
import { getReplicationStatus } from './db/replication.js';
import { hasIncompleteRecoveryMarker } from './db/snapshot.js';
import { getDb } from './db/database.js';
import { isActiveActiveMode, isPostgresEnabled } from './db/postgres-fencing.js';
import { createReplicationTransport } from './replication/transport.js';
import { createReplicationHandlers } from './replication/handlers.js';
import { standbyLifecycle } from './replication/standby-lifecycle.js';
import { syncManager } from './replication/sync-manager.js';
import { sqliteAdapter } from './db/adapter/index.js';

export function createApp() {
  const app = express();
  if (!isPostgresEnabled()) {
    sqliteAdapter.connect();
    initializeOwnershipSchema();
  }
  const isProduction = process.env.NODE_ENV === 'production';

  // Enable trust proxy for reverse proxies & Cloudflare CDN
  app.set('trust proxy', 1);

  // 1. Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: false, // Managed by reverse proxy / CDN headers in production
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  // 2. CORS Configuration
  const extraCorsOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const allowedOrigins = Array.from(
    new Set([
      process.env.FRONTEND_URL,
      process.env.BETTER_AUTH_URL,
      ...extraCorsOrigins,
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000'
    ].filter(Boolean) as string[])
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin) return callback(null, true);
        if (!isProduction || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Cookie'],
      exposedHeaders: ['Set-Cookie']
    })
  );

  // 3. Rate Limiting for Security
  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 600, // Limit each IP to 600 requests per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests, please try again later.' }
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30, // Limit sensitive auth operations to 30 per 15 minutes per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many authentication attempts, please try again later.' }
  });

  const verificationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 45, // Limit verification challenge & confirmation attempts per IP/user
    validate: { keyGeneratorIpFallback: false, xForwardedForHeader: false, default: false },
    keyGenerator: (req: express.Request) => {
      const authHeader = req.headers.authorization;
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      return authHeader ? `${ip}:${authHeader.slice(-16)}` : ip;
    },
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many profile verification requests, please try again in a few minutes.' }
  });

  app.use('/api/', generalLimiter);
  app.use('/api/auth/sign-in', authLimiter);
  app.use('/api/auth/sign-up', authLimiter);
  app.use('/api/auth/forget-password', authLimiter);
  app.use('/api/auth/reset-password', authLimiter);
  app.use('/api/auth/send-verification-email', authLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/profiles/verification', verificationLimiter);
  app.use('/api/platforms/verification', verificationLimiter);

  // Protect custom auth and Better Auth mutations as well as application APIs.
  app.use('/api', writeAdmissionMiddleware);

  // 4. Custom Auth helper endpoints (mounted before catch-all Better Auth handler)
  app.use('/api/auth', authRouter);

  // 5. Better Auth Central Handler
  // Note: Better Auth must be mounted BEFORE body-parsing middleware to handle its own request streams
  app.all('/api/auth/*', toNodeHandler(auth));

  // 6. Request Body Parsing for standard API and domain endpoints
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // 7. Health Endpoints
  const healthResponse = (req: express.Request, res: express.Response) => {
    const autoSyncEnabled = process.env.ENABLE_AUTO_SYNC !== 'false';
    const isSqliteTestFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    const dbMode =
      !isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')
        ? 'postgresql'
        : process.env.TURSO_DATABASE_URL
          ? 'turso-libsql'
          : 'sqlite-local';
    res.json({
      status: 'ok',
      service: 'codepulse-backend',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      version: process.env.APP_VERSION || process.env.GIT_SHA || '1.0.0',
      nodeRole: isActiveActiveMode() ? 'active' : (process.env.NODE_ROLE || 'primary'),
      deploymentMode: isActiveActiveMode() ? 'active-active' : 'active-passive',
      nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse',
      autoSyncEnabled: isActiveActiveMode() ? process.env.ENABLE_AUTO_SYNC === 'true' : autoSyncEnabled,
      dbMode,
      auth: 'better-auth',
      environment: process.env.NODE_ENV || 'development'
    });
  };

  app.get('/health', healthResponse);
  app.get('/api/health', healthResponse);

  app.get('/health/live', (_req, res) => res.json({ status: 'ok', role: process.env.NODE_ROLE || 'primary' }));
  app.get('/health/ready', async (_req, res) => {
    const role = (process.env.NODE_ROLE || 'primary').toLowerCase();
    const isSqliteTestFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    if (!process.env.DATABASE_URL || isSqliteTestFixture) {
      const dbHealth = sqliteAdapter.healthCheck();
      return res.status(dbHealth.ok ? 200 : 503).json({ ready: dbHealth.ok, role, source: 'sqlite-local' });
    }
    try {
      const { postgresAdapter } = await import('./db/adapter/postgres.adapter.js');
      const pool = postgresAdapter.getPool();
      if (isActiveActiveMode()) {
        await pool.query('SELECT 1');
        return res.status(200).json({
          ready: true,
          mode: 'active-active',
          role: 'active',
          nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse',
          source: 'postgresql'
        });
      }
      const { isPrimaryWriteEnabled } = await import('./db/postgres-fencing.js');
      const { rows } = await pool.query(
        'SELECT holder_node_id, leadership_epoch, lease_expires_at FROM ownership_state WHERE id = 1'
      );
      const row = rows[0];
      const leaseValid = Boolean(row?.lease_expires_at && new Date(row.lease_expires_at).getTime() > Date.now());
      if (role === 'primary') {
        const nodeId = process.env.NODE_ID || process.env.REPLICATION_NODE_ID || 'codepulse';
        const ready = Boolean(row && row.holder_node_id === nodeId && leaseValid && isPrimaryWriteEnabled());
        return res.status(ready ? 200 : 503).json({ ready, role, source: 'postgresql', leaseValid, epoch: row?.leadership_epoch ?? 0 });
      }
      return res.status(200).json({ ready: true, role, source: 'postgresql', leaseValid, epoch: row?.leadership_epoch ?? 0 });
    } catch {
      return res.status(503).json({ ready: false, role, source: 'postgresql', error: 'DATABASE_UNAVAILABLE' });
    }
  });
  app.get('/health/database', async (_req, res) => {
    const isSqliteTestFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    if (!process.env.DATABASE_URL || isSqliteTestFixture) {
      const health = sqliteAdapter.healthCheck();
      return res.status(health.ok ? 200 : 503).json(health);
    }
    try {
      const { postgresAdapter } = await import('./db/adapter/postgres.adapter.js');
      await postgresAdapter.getPool().query('SELECT 1');
      return res.status(200).json({ ok: true, mode: 'postgresql' });
    } catch {
      return res.status(503).json({ ok: false, mode: 'postgresql', error: 'DATABASE_UNAVAILABLE' });
    }
  });
  app.get('/health/cache', async (_req, res) => {
    const { readCache } = await import('./db/read-cache.js');
    res.json(readCache.getHealth());
  });
  app.get('/health/ownership', async (_req, res) => {
    const role = (process.env.NODE_ROLE || 'primary').toLowerCase();
    const required = process.env.WRITE_AUTHORITY_REQUIRED === 'true' || process.env.NODE_ENV === 'production';
    const dbPath = process.env.DATABASE_PATH || '';
    const promotion = isPromotionEligible(dbPath);
    if (process.env.DATABASE_URL) {
      try {
        const { postgresAdapter } = await import('./db/adapter/postgres.adapter.js');
        const { isPrimaryWriteEnabled } = await import('./db/postgres-fencing.js');
        const { rows } = await postgresAdapter.getPool().query(
          'SELECT holder_node_id, leadership_epoch, lease_expires_at FROM ownership_state WHERE id = 1'
        );
        const row = rows[0];
        const leaseValid = Boolean(row?.lease_expires_at && new Date(row.lease_expires_at).getTime() > Date.now());
        const status = !row ? 'unavailable' : leaseValid ? 'present' : 'expired';
        return res.status(role === 'primary' && !leaseValid ? 503 : 200).json({
          source: 'postgresql',
          status,
          role,
          holderNodeId: row?.holder_node_id || null,
          leadershipEpoch: Number(row?.leadership_epoch ?? 0),
          expiresAt: row?.lease_expires_at || null,
          leaseValid,
          fencingActive: isPrimaryWriteEnabled(),
          promotionEligible: promotion.eligible,
          promotionBlockedReason: promotion.eligible ? null : promotion.reason
        });
      } catch {
        return res.status(503).json({
          source: 'postgresql',
          status: 'unavailable',
          role,
          holderNodeId: null,
          leadershipEpoch: 0,
          expiresAt: null,
          leaseValid: false,
          fencingActive: false,
          promotionEligible: false,
          promotionBlockedReason: 'DATABASE_UNAVAILABLE'
        });
      }
    }
    const lease = readOwnership();
    res.json({
      source: 'sqlite-local',
      status: required ? (lease ? 'present' : 'unavailable') : 'not_required',
      role,
      holderNodeId: lease?.holderNodeId || null,
      leadershipEpoch: lease?.leadershipEpoch ?? 0,
      expiresAt: lease?.expiresAt || null,
      promotionEligible: promotion.eligible,
      promotionBlockedReason: promotion.eligible ? null : promotion.reason
    });
  });
  app.get('/health/replication', async (_req, res) => {
    const dbStatus = getReplicationStatus(getDb());
    const syncHealth = syncManager.getSyncHealth();
    let postgresLeadershipEpoch: number | null = null;
    if (process.env.DATABASE_URL) {
      try {
        const { postgresAdapter } = await import('./db/adapter/postgres.adapter.js');
        const { rows } = await postgresAdapter.getPool().query('SELECT leadership_epoch FROM ownership_state WHERE id = 1');
        postgresLeadershipEpoch = rows[0] ? Number(rows[0].leadership_epoch) : null;
      } catch {
        postgresLeadershipEpoch = null;
      }
    }
    res.json({
      ...dbStatus,
      ...syncHealth,
      postgresLeadershipEpoch
    });
  });
  app.get('/health/memory', (_req, res) => {
    const dbHealth = sqliteAdapter.healthCheck();
    const syncHealth = syncManager.getSyncHealth();
    const repStatus = getReplicationStatus(getDb());
    const lease = readOwnership();
    res.status(dbHealth.ok ? 200 : 503).json({
      status: dbHealth.ok ? 'ok' : 'degraded',
      role: syncHealth.role,
      peerConnected: syncHealth.peerConnected,
      lastSuccessfulSyncAt: syncHealth.lastSuccessfulSyncAt,
      localSequence: syncHealth.localSequence,
      peerSequence: syncHealth.peerSequence,
      replicationLag: syncHealth.replicationLag,
      pendingEventCount: syncHealth.pendingEventCount,
      lastCheckpointAt: syncHealth.lastCheckpointAt,
      stateChecksum: repStatus.stateChecksum,
      leadershipEpoch: lease?.leadershipEpoch ?? repStatus.leadershipEpoch ?? 0
    });
  });
  app.get('/health/recovery', (_req, res) => {
    const dbPath = process.env.DATABASE_PATH || '';
    const incomplete = hasIncompleteRecoveryMarker(dbPath);
    const syncHealth = syncManager.getSyncHealth();
    const promotion = isPromotionEligible(dbPath, incomplete);
    res.status(incomplete ? 503 : 200).json({
      status: incomplete ? 'incomplete_recovery' : syncHealth.recoveryStatus,
      incompleteRecoveryMarker: incomplete,
      snapshotStatus: syncHealth.snapshotStatus,
      recoveryStatus: syncHealth.recoveryStatus,
      promotionEligible: promotion.eligible,
      promotionBlockedReason: promotion.eligible ? null : promotion.reason,
      lastError: syncHealth.lastError
    });
  });
  app.get('/health/standby', (_req, res) => {
    const syncHealth = syncManager.getSyncHealth();
    const standbyHealth = standbyLifecycle.getStandbyHealth();
    res.json({
      ...standbyHealth,
      peerConnected: syncHealth.peerConnected,
      lastSuccessfulSyncAt: syncHealth.lastSuccessfulSyncAt,
      pendingEventCount: syncHealth.pendingEventCount,
      localSequence: syncHealth.localSequence,
      peerSequence: syncHealth.peerSequence,
      replicationLag: syncHealth.replicationLag
    });
  });
  // Intentionally unconfigured unless both peer secret and node identity are
  // supplied. This is an internal peer endpoint, not a public API.
  app.use('/internal/replication', createReplicationTransport(createReplicationHandlers()));

  // 8. Domain & Application API Routers
  app.use('/api', domainRouter);
  app.use('/api', portalRouter);
  app.use('/api', apiRouter);

  // 8b. Optional Single-Port Static Frontend Serving (for InstaBox / VPS / Docker)
  const frontendCandidates = [
    path.resolve(process.cwd(), 'frontend/dist'),
    path.resolve(process.cwd(), '../frontend/dist')
  ];
  const frontendDistPath = frontendCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (process.env.SERVE_FRONTEND === 'true' && frontendDistPath) {
    app.use(express.static(frontendDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        return next();
      }
      res.sendFile(path.join(frontendDistPath, 'index.html'));
    });
  }

  // 9. 404 & Error Handlers
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
