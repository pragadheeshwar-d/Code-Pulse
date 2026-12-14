import cron from 'node-cron';
import { SyncService } from '../services/sync.service.js';
import { getDb } from '../db/database.js';
import { runDatabaseMaintenance } from '../db/maintenance.js';
import { LeaderboardService } from '../services/leaderboard.service.js';

const leaderboardService = new LeaderboardService();

let cronTask: cron.ScheduledTask | null = null;
let maintenanceTask: cron.ScheduledTask | null = null;
let isSyncCycleRunning = false;
let isMaintenanceRunning = false;
const syncService = new SyncService();

const USER_SYNC_TIMEOUT_MS = 90000;
const MAX_SYNC_RETRIES = 1;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function syncUserWithRetry(userId: string): Promise<void> {
  let attempt = 0;
  while (attempt <= MAX_SYNC_RETRIES) {
    try {
      await withTimeout(syncService.syncAll(userId), USER_SYNC_TIMEOUT_MS, `AutoSync(${userId})`);
      return;
    } catch (err: any) {
      attempt += 1;
      if (attempt > MAX_SYNC_RETRIES) {
        throw err;
      }
      const backoffMs = 2000 * attempt;
      console.warn(`[AutoSync] Transient error for user ${userId}, retrying in ${backoffMs}ms: ${err.message}`);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
}

export function startAutoSyncJob() {
  const db = getDb();

  if (cronTask) {
    cronTask.stop();
  }
  if (maintenanceTask) {
    maintenanceTask.stop();
  }

  // Periodic evaluation cycle runs every 30 minutes to evaluate each user's individual schedule
  cronTask = cron.schedule('*/30 * * * *', async () => {
    if (isSyncCycleRunning) {
      console.warn('[AutoSync] Skipping scheduled cycle because a previous sync cycle is still running.');
      return;
    }
    isSyncCycleRunning = true;
    const cycleStart = Date.now();
    console.log(`[AutoSync] Running periodic per-user sync evaluation at ${new Date().toISOString()}`);
    try {
      const users = db.prepare(`
        SELECT u.id, COALESCE(s.auto_sync_interval, '12h') as auto_sync_interval
        FROM users u
        LEFT JOIN user_settings s ON u.id = s.user_id
        WHERE COALESCE(s.auto_sync_interval, '12h') != 'manual'
      `).all() as { id: string; auto_sync_interval: string }[];

      const now = Date.now();

      for (const u of users) {
        let intervalMs = 12 * 60 * 60 * 1000;
        if (u.auto_sync_interval === '6h') intervalMs = 6 * 60 * 60 * 1000;
        else if (u.auto_sync_interval === '24h') intervalMs = 24 * 60 * 60 * 1000;

        // Check most recent sync timestamp across user's connected platforms
        const latestSync = db.prepare(`
          SELECT MAX(last_synced_at) as last_sync
          FROM platform_accounts
          WHERE user_id = ? AND connection_status = 'connected' AND is_verified = 1
        `).get(u.id) as { last_sync: string | null };

        const lastSyncTime = latestSync?.last_sync ? new Date(latestSync.last_sync).getTime() : 0;
        const elapsed = now - lastSyncTime;

        if (elapsed >= intervalMs) {
          try {
            console.log(`[AutoSync] Synchronizing user ${u.id} (interval: ${u.auto_sync_interval}, elapsed: ${Math.round(elapsed / 60000)}m)`);
            await syncUserWithRetry(u.id);
          } catch (err: any) {
            console.error(`[AutoSync] Error syncing user ${u.id}:`, err.message);
          }
        }
      }
      console.log(`[AutoSync] Cycle completed in ${Date.now() - cycleStart}ms.`);
      try {
        leaderboardService.recalculateAll();
      } catch (lbErr: any) {
        console.warn('[AutoSync] Leaderboard recalculation warning:', lbErr.message);
      }
    } catch (err: any) {
      console.error('[AutoSync] Error during background evaluation cycle:', err.message);
    } finally {
      isSyncCycleRunning = false;
    }
  });

  // Daily database maintenance schedule runs at 03:00 UTC
  maintenanceTask = cron.schedule('0 3 * * *', async () => {
    if (isMaintenanceRunning) {
      console.warn('[AutoSync] Skipping maintenance because a previous run is still active.');
      return;
    }
    isMaintenanceRunning = true;
    try {
      console.log(`[AutoSync] Running scheduled database maintenance routine at ${new Date().toISOString()}`);
      await runDatabaseMaintenance();
    } finally {
      isMaintenanceRunning = false;
    }
  });

  console.log('[AutoSync] Per-user background auto-sync scheduler active (30m evaluation cycle, daily maintenance at 03:00 UTC).');
}

export function stopAutoSyncJob() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }
  if (maintenanceTask) {
    maintenanceTask.stop();
    maintenanceTask = null;
  }
}
