import type { DatabaseSync } from 'node:sqlite';

export interface DatabaseAdapter {
  connect(): void;
  disconnect(): void;
  query<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
  transaction<T>(work: (db: DatabaseSync) => T): T;
  healthCheck(): { ok: boolean; mode: string };
  runMigrations(): void;
}
