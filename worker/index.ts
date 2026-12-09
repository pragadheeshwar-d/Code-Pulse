import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './types';
import { initializeDatabase } from './db/schema';
import authRoutes from './routes/auth';
import apiRoutes from './routes/api';
import domainRoutes from './routes/domain';
import { SyncService } from './services/sync';
import { WorkerLeaderboardService } from './services/leaderboard';

const app = new Hono<AppEnv>();

let dbInitialized = false;

app.use('/api/*', async (c, next) => {
  if (!dbInitialized && c.env?.DB) {
    try {
      await initializeDatabase(c.env.DB);
      dbInitialized = true;
    } catch (err) {
      console.error('[DB Init Error]:', err);
    }
  }
  await next();
});

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Cookie'],
    exposeHeaders: ['Set-Cookie']
  })
);

app.onError((err, c) => {
  console.error('[Worker Error]:', err);
  const msg = err.message || 'An unexpected server error occurred';
  return c.json({
    success: false,
    message: msg,
    error: msg
  }, 500);
});

app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));
app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

app.route('/api/auth', authRoutes);
app.route('/api', domainRoutes);
app.route('/api', apiRoutes);

app.all('*', (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  
  async scheduled(event: ScheduledEvent, env: AppEnv['Bindings'], ctx: ExecutionContext) {
    const db = env.DB;
    const syncService = new SyncService(db);
    
    try {
      const { results: users } = await db.prepare(
        `SELECT DISTINCT user_id as id FROM platform_accounts WHERE connection_status IN ('connected', 'error') AND is_verified = 1`
      ).all<{ id: string }>();
      
      for (const user of users) {
        try {
          await syncService.syncAll(user.id);
        } catch (e) {
          console.error(`[AutoSync] Failed for user ${user.id}:`, e);
        }
      }

      try {
        await new WorkerLeaderboardService(db).recalculateAll();
      } catch (e) {
        console.error('[AutoSync] Leaderboard recalculateAll failed:', e);
      }
    } catch (e) {
      console.error('[AutoSync] Failed to fetch users:', e);
    }
  }
};
