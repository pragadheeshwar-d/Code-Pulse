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
import phase6Router from './routes/phase6.routes.js';
import phase7Router from './routes/phase7.routes.js';
import mfaRouter from './routes/mfa.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { isPostgresEnabled } from './db/postgres-fencing.js';
import { sqliteAdapter } from './db/adapter/index.js';
import { randomUUID } from 'node:crypto';
import { getRuntimeMetrics, logStructured, recordRequestMetric } from './utils/runtimeMetrics.js';
import { requireAuth, requireRole, resolveAuth } from './middleware/auth.middleware.js';
import { isServerDraining, setServerDraining, verifyGatewayOrigin } from './middleware/gatewayOrigin.middleware.js';
import { idempotencyMiddleware } from './middleware/idempotency.middleware.js';

export function createApp() {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';

  if (isProduction && !process.env.DATABASE_URL) {
    throw new Error('POSTGRES_REQUIRED_IN_PRODUCTION: DATABASE_URL is required; SQLite fallback is disabled.');
  }
  if (!isPostgresEnabled() && !isProduction) {
    sqliteAdapter.connect();
  }

  // Enable trust proxy for reverse proxies (e.g. InstaBox / Nginx)
  app.set('trust proxy', 1);

  // 1. Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy:
        isProduction && process.env.SERVE_FRONTEND !== 'true'
          ? {
              directives: {
                defaultSrc: ["'none'"],
                frameAncestors: ["'none'"]
              }
            }
          : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  // 2. CORS Configuration
  const extraCorsOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const devOrigins = isProduction
    ? []
    : [
        'http://localhost:5173',
        'http://localhost:3000',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:3000'
      ];

  const allowedOrigins = Array.from(
    new Set([
      process.env.FRONTEND_URL,
      process.env.BETTER_AUTH_URL,
      ...extraCorsOrigins,
      ...devOrigins
    ].filter(Boolean) as string[])
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin) return callback(null, true);
        if (!isProduction || allowedOrigins.includes(origin)) {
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
    max: Math.max(60, Number(process.env.RATE_LIMIT_MAX || 600)), // Limit each IP to 600 requests per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests, please try again later.' }
  });

  // Request ID + lightweight latency metrics
  app.use((req, res, next) => {
    const requestId = (req.headers['x-request-id'] as string) || randomUUID().slice(0, 12);
    res.setHeader('X-Request-Id', requestId);
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      recordRequestMetric(durationMs, res.statusCode);
      if (res.statusCode >= 500) {
        logStructured('error', 'http.request.error', {
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(2))
        });
      }
    });
    next();
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.VITEST === 'true' ? 120 : 30, // Limit sensitive auth operations to 30 per 15 minutes per IP in production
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

  const metricsLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many metrics requests, please slow down.' }
  });

  app.use('/api/', generalLimiter);
  app.use(verifyGatewayOrigin);
  app.use('/api/auth/sign-in', authLimiter);
  app.use('/api/auth/sign-up', authLimiter);
  app.use('/api/auth/forget-password', authLimiter);
  app.use('/api/auth/reset-password', authLimiter);
  app.use('/api/auth/send-verification-email', authLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/two-factor', authLimiter);
  app.use('/api/admin/mfa/enroll', authLimiter);
  app.use('/api/admin/mfa/verify', authLimiter);
  app.use('/api/admin/mfa/reauth', authLimiter);
  app.use('/api/profiles/verification', verificationLimiter);
  app.use('/api/platforms/verification', verificationLimiter);

  // 4. Custom Auth helper endpoints (mounted before catch-all Better Auth handler)
  app.use('/api/auth', authRouter);

  // 5. Better Auth Central Handler
  // Note: Better Auth must be mounted BEFORE body-parsing middleware to handle its own request streams
  const betterAuthHandler = toNodeHandler(auth);
  app.all('/api/auth/*', (req, res, next) => {
    Promise.resolve(betterAuthHandler(req, res)).catch((err) => {
      console.error('[BetterAuth] Handler error:', err?.message || err);
      if (!res.headersSent) {
        res.status(503).json({
          success: false,
          error: 'Authentication service is temporarily unavailable. Please try again.'
        });
        return;
      }
      next(err);
    });
  });

  // 6. Request Body Parsing for standard API and domain endpoints
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // 7. Health Endpoints
  const healthResponse = (_req: express.Request, res: express.Response) => {
    const autoSyncEnabled = process.env.ENABLE_AUTO_SYNC === 'true';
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
      deploymentMode: 'single-instance',
      autoSyncEnabled,
      dbMode,
      auth: 'better-auth',
      environment: process.env.NODE_ENV || 'development'
    });
  };

  app.get('/health', healthResponse);
  app.get('/api/health', healthResponse);

  let lastSchemaCheckAt = 0;
  let lastSchemaOk = false;
  let lastMissingTables: string[] = [];

  app.get('/health/live', (_req, res) => res.json({ status: 'ok', deploymentMode: 'active-standby' }));
  app.get('/health/ready', async (_req, res) => {
    if (isServerDraining()) {
      return res.status(503).json({ ready: false, draining: true, mode: process.env.DEPLOYMENT_MODE || 'active-standby' });
    }
    const isSqliteFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    if (isSqliteFixture && !isProduction) {
      const dbHealth = sqliteAdapter.healthCheck();
      return res.status(dbHealth.ok ? 200 : 503).json({ ready: dbHealth.ok, mode: 'test-sqlite', source: 'sqlite-local' });
    }
    if (!process.env.DATABASE_URL) {
      if (!isProduction && process.env.ALLOW_DEV_SQLITE === 'true') {
        const dbHealth = sqliteAdapter.healthCheck();
        return res.status(dbHealth.ok ? 200 : 503).json({ ready: dbHealth.ok, mode: 'dev-sqlite', source: 'sqlite-local' });
      }
      return res.status(503).json({ ready: false, mode: 'postgresql', error: 'POSTGRES_CONFIGURATION_MISSING' });
    }
    try {
      const { postgresAdapter } = await import('./db/adapter/postgres.adapter.js');
      await postgresAdapter.getPool().query('SELECT 1');
      if (!lastSchemaOk || Date.now() - lastSchemaCheckAt > 30_000) {
        const schema = await postgresAdapter.verifyRequiredSchema();
        lastSchemaOk = schema.ok;
        lastMissingTables = schema.missingTables;
        lastSchemaCheckAt = Date.now();
      }
      if (!lastSchemaOk) {
        return res.status(503).json({
          ready: false,
          mode: 'postgresql',
          source: 'postgresql',
          error: 'AUTH_OR_APP_SCHEMA_UNAVAILABLE',
          missingTables: lastMissingTables
        });
      }
      return res.status(200).json({
        ready: true,
        dbConnected: true,
        nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse',
        version: process.env.APP_VERSION || process.env.GIT_SHA || '1.0.0',
        mode: 'postgresql',
        source: 'postgresql'
      });
    } catch {
      lastSchemaOk = false;
      return res.status(503).json({ ready: false, dbConnected: false, mode: 'postgresql', source: 'postgresql', error: 'DATABASE_UNAVAILABLE' });
    }
  });

  app.post('/_internal/quiesce', async (req, res) => {
    const opsSecret = process.env.OPS_AUTH_SECRET || process.env.GATEWAY_ORIGIN_SECRET;
    const provided = req.headers['x-ops-secret'] as string | undefined;
    if (!opsSecret || !provided || provided !== opsSecret) {
      return res.status(401).json({ success: false, error: 'Unauthorized internal lifecycle call' });
    }
    const { syncJobService } = await import('./services/syncJob.service.js');
    syncJobService.stopRecoveryLoop();
    return res.json({ success: true, quiesced: true, nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse' });
  });

  app.post('/_internal/drain', async (req, res) => {
    const opsSecret = process.env.OPS_AUTH_SECRET || process.env.GATEWAY_ORIGIN_SECRET;
    const provided = req.headers['x-ops-secret'] as string | undefined;
    if (!opsSecret || !provided || provided !== opsSecret) {
      return res.status(401).json({ success: false, error: 'Unauthorized internal lifecycle call' });
    }
    setServerDraining(true);
    const { syncJobService } = await import('./services/syncJob.service.js');
    syncJobService.stopRecoveryLoop();
    await syncJobService.drain(4000);
    return res.json({ success: true, draining: true, nodeId: process.env.NODE_ID || process.env.SERVER_ID || 'codepulse' });
  });
  app.get('/health/database', async (_req, res) => {
    const isSqliteFixture =
      (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
      Boolean(process.env.DATABASE_PATH) &&
      process.env.DB_DIALECT !== 'postgres';
    if (isSqliteFixture && !isProduction) {
      const health = sqliteAdapter.healthCheck();
      return res.status(health.ok ? 200 : 503).json(health);
    }
    if (!process.env.DATABASE_URL) {
      return res.status(503).json({ ok: false, mode: 'postgresql', error: 'POSTGRES_CONFIGURATION_MISSING' });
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

  // 8. Domain & Application API Routers
  // Default sensitive/authenticated API responses to private, no-store for CDN/Cloudflare safety
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' || req.headers.authorization || req.headers.cookie) {
      res.setHeader('Cache-Control', 'private, no-store');
    }
    next();
  });
  app.get('/api/admin/metrics', metricsLimiter, requireAuth, requireRole('super_admin'), (_req, res) => {
    res.json({ success: true, data: getRuntimeMetrics() });
  });
  app.use('/api', resolveAuth, idempotencyMiddleware);
  app.use('/api', domainRouter);
  app.use('/api', portalRouter);
  app.use('/api/admin/mfa', mfaRouter);
  app.use('/api', phase6Router);
  app.use('/api', phase7Router);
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
