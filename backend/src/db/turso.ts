export interface LibsqlDatabaseLike {
  exec(sql: string): unknown;
  prepare(sql: string): unknown;
  close(): void;
  sync?(): Promise<unknown> | unknown;
}

/**
 * Opens a Turso / libSQL embedded replica when TURSO_DATABASE_URL is configured.
 * Uses dynamic require so single-node environments without the native `libsql`
 * package continue using built-in `node:sqlite` with zero overhead.
 */
export function openTursoReplica(localDbPath: string): LibsqlDatabaseLike {
  const syncUrl = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

  if (!syncUrl) {
    throw new Error('TURSO_DATABASE_URL is not set.');
  }
  if (!authToken) {
    throw new Error('TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is set.');
  }

  let LibsqlDatabase: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('libsql');
    LibsqlDatabase = mod.default || mod;
  } catch (err: any) {
    throw new Error(
      `TURSO_DATABASE_URL is configured, but the "libsql" package is not installed (${err?.message || 'missing module'}). Run "npm install libsql" in backend/.`
    );
  }

  const syncIntervalSeconds = Number(process.env.TURSO_SYNC_INTERVAL_SEC || 30);
  const db: LibsqlDatabaseLike = new LibsqlDatabase(localDbPath, {
    syncUrl,
    authToken,
    ...(Number.isFinite(syncIntervalSeconds) && syncIntervalSeconds > 0
      ? { syncPeriod: syncIntervalSeconds }
      : {})
  });

  return db;
}

export async function syncTursoReplica(db: unknown): Promise<void> {
  const candidate = db as Partial<LibsqlDatabaseLike> | null | undefined;
  if (candidate && typeof candidate.sync === 'function') {
    await candidate.sync();
  }
}
