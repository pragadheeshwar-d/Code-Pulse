import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['tests/setup.ts'],
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 120_000,
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      // Retired multi-server, Cloudflare gateway, and SQLite-replication tests
      'tests/active_active_v2.test.ts',
      'tests/alternation-and-hardening.test.ts',
      'tests/distributed_ownership.e2e.test.ts',
      'tests/failover.readiness.test.ts',
      'tests/instabox.database.test.ts',
      'tests/primaryDiscovery.test.ts',
      'tests/two_process_shared_pg.test.ts',
      'tests/two_server_sync.e2e.test.ts',
      'tests/replication.handlers.coverage.test.ts',
      'tests/replication.migration.test.ts',
      'tests/replication.receiver.test.ts',
      'tests/snapshot.recovery.test.ts',
    ],
  },
});
