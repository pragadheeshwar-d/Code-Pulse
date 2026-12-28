const DB_NAME = 'codepulse_l1_cache';
const DB_VERSION = 1;
const STORE_NAME = 'entries';
const MAX_MEMORY_ENTRIES = 120;
const MAX_IDB_ENTRIES = 150;

export interface BrowserCacheEntry<T = unknown> {
  key: string;
  userId: string;
  data: T;
  storedAt: number;
  expiresAt: number;
  schemaVersion: string;
}

const memoryCache = new Map<string, BrowserCacheEntry<unknown>>();
let broadcastChannel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    try {
      broadcastChannel = new BroadcastChannel('codepulse_cache_sync');
      broadcastChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'CLEAR_ALL') {
          memoryCache.clear();
        } else if (msg?.type === 'INVALIDATE_PREFIX' && typeof msg.prefix === 'string') {
          for (const k of memoryCache.keys()) {
            if (k.startsWith(msg.prefix)) memoryCache.delete(k);
          }
        }
      };
    } catch {
      return null;
    }
  }
  return broadcastChannel;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('storedAt', 'storedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getBrowserCache<T>(key: string, userId: string): Promise<{ entry: BrowserCacheEntry<T>; isStale: boolean } | null> {
  const now = Date.now();
  const mem = memoryCache.get(key) as BrowserCacheEntry<T> | undefined;
  if (mem && mem.userId === userId) {
    return { entry: mem, isStale: mem.expiresAt <= now };
  }

  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const res = req.result as BrowserCacheEntry<T> | undefined;
        if (!res || res.userId !== userId || res.schemaVersion !== 'v2') {
          resolve(null);
          return;
        }
        memoryCache.set(key, res);
        resolve({ entry: res, isStale: res.expiresAt <= now });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setBrowserCache<T>(key: string, userId: string, data: T, ttlMs: number): Promise<void> {
  const now = Date.now();
  const entry: BrowserCacheEntry<T> = {
    key,
    userId,
    data,
    storedAt: now,
    expiresAt: now + ttlMs,
    schemaVersion: 'v2'
  };

  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  memoryCache.set(key, entry);

  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result > MAX_IDB_ENTRIES) {
          const idx = store.index('storedAt');
          const curReq = idx.openCursor();
          let toDelete = countReq.result - MAX_IDB_ENTRIES;
          curReq.onsuccess = () => {
            const cursor = curReq.result;
            if (cursor && toDelete > 0) {
              cursor.delete();
              toDelete--;
              cursor.continue();
            }
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function invalidateBrowserCachePrefix(prefix: string): Promise<void> {
  for (const k of memoryCache.keys()) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
  }
  getChannel()?.postMessage({ type: 'INVALIDATE_PREFIX', prefix });

  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (String(cursor.key).startsWith(prefix)) cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllBrowserCaches(): Promise<void> {
  memoryCache.clear();
  getChannel()?.postMessage({ type: 'CLEAR_ALL' });
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
