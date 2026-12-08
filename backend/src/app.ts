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
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

export function createApp() {
  const app = express();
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
    res.json({
      status: 'ok',
      service: 'codepulse-backend',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      version: process.env.APP_VERSION || process.env.GIT_SHA || '1.0.0',
      nodeRole: process.env.NODE_ROLE || 'primary',
      autoSyncEnabled,
      dbMode: process.env.TURSO_DATABASE_URL ? 'turso-libsql' : 'sqlite-local',
      auth: 'better-auth',
      environment: process.env.NODE_ENV || 'development'
    });
  };

  app.get('/health', healthResponse);
  app.get('/api/health', healthResponse);

  // 8. Domain & Application API Routers
  app.use('/api', domainRouter);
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
