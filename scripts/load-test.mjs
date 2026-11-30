/**
 * CodePulse Real-World High-Concurrency Load Testing Suite
 * Benchmarks API throughput, latency distribution (p50, p90, p95, p99),
 * and error rates under heavy concurrent traffic.
 */

import { createApp } from '../backend/dist/app.js';
import { initializeDatabase } from '../backend/dist/db/schema.js';
import { closeDb, getDb } from '../backend/dist/db/database.js';

process.env.DATABASE_PATH = ':memory:';
process.env.JWT_SECRET = 'load_test_jwt_secret_min_32_characters_benchmark_safe';
process.env.NODE_ENV = 'production';

async function runLoadBenchmark() {
  console.log('='.repeat(70));
  console.log('  CodePulse High-Concurrency Real-World Load Testing Suite');
  console.log('='.repeat(70));

  initializeDatabase();
  const db = getDb();
  
  // Seed sample data for user_default
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO platform_accounts (id, user_id, platform, username, profile_url, connection_status, created_at, updated_at)
    VALUES ('pa_load_lc', 'user_default', 'leetcode', 'benchmark_user', 'http://lc', 'connected', ?, ?)
  `).run(now, now);

  db.prepare(`
    INSERT OR IGNORE INTO stat_snapshots (id, platform_account_id, user_id, platform, total_solved, easy_solved, medium_solved, hard_solved, rating, recorded_at)
    VALUES ('snap_load_1', 'pa_load_lc', 'user_default', 'leetcode', 250, 100, 120, 30, 1920, ?)
  `).run(now);

  for (let d = 0; d < 30; d++) {
    const actDate = new Date(Date.now() - d * 86400000).toISOString().split('T')[0];
    db.prepare(`
      INSERT OR IGNORE INTO activity_records (id, user_id, platform, activity_date, problems_solved, submissions)
      VALUES (?, 'user_default', 'leetcode', ?, 5, 10)
    `).run(`act_load_${d}`, actDate);
  }

  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;

  console.log(`[LoadTest] Local in-process server started on port ${port}`);

  const endpoints = [
    { name: 'GET /health', path: '/health' },
    { name: 'GET /api/health', path: '/api/health' },
    { name: 'GET /api/platforms', path: '/api/platforms' },
    { name: 'GET /api/streaks', path: '/api/streaks' },
    { name: 'GET /api/progress', path: '/api/progress?period=30d' }
  ];

  const CONCURRENCY = 50;
  const TOTAL_REQUESTS = 1000;

  console.log(`[LoadTest] Target Total Requests: ${TOTAL_REQUESTS}`);
  console.log(`[LoadTest] Concurrent Connections: ${CONCURRENCY}`);
  console.log(`[LoadTest] Testing ${endpoints.length} active endpoints under load...\n`);

  const latencies = [];
  const statusCodes = {};
  let completed = 0;
  let failed = 0;

  const tStart = performance.now();

  let queueIndex = 0;
  async function worker() {
    while (queueIndex < TOTAL_REQUESTS) {
      const currentIdx = queueIndex++;
      const ep = endpoints[currentIdx % endpoints.length];
      const clientIp = `192.168.1.${(currentIdx % 30) + 1}`;
      const reqStart = performance.now();
      try {
        const res = await fetch(`${baseUrl}${ep.path}`, {
          headers: {
            'X-Forwarded-For': clientIp
          }
        });
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        statusCodes[res.status] = (statusCodes[res.status] || 0) + 1;
        if (res.ok) completed++;
        else failed++;
      } catch (err) {
        failed++;
        statusCodes['ERR'] = (statusCodes['ERR'] || 0) + 1;
      }
    }
  }

  // Spawn concurrency workers
  const workers = Array.from({ length: CONCURRENCY }, () => worker());
  await Promise.all(workers);

  const totalTimeSec = (performance.now() - tStart) / 1000;
  const rps = Math.round(TOTAL_REQUESTS / totalTimeSec);

  latencies.sort((a, b) => a - b);
  const min = latencies[0].toFixed(2);
  const max = latencies[latencies.length - 1].toFixed(2);
  const p50 = latencies[Math.floor(latencies.length * 0.5)].toFixed(2);
  const p90 = latencies[Math.floor(latencies.length * 0.9)].toFixed(2);
  const p95 = latencies[Math.floor(latencies.length * 0.95)].toFixed(2);
  const p99 = latencies[Math.floor(latencies.length * 0.99)].toFixed(2);
  const avg = (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2);

  server.close();
  closeDb();

  console.log('-'.repeat(70));
  console.log('  LOAD TEST RESULTS & LATENCY DISTRIBUTION');
  console.log('-'.repeat(70));
  console.log(`  Total Requests Executed : ${TOTAL_REQUESTS}`);
  console.log(`  Concurrency Level       : ${CONCURRENCY} connections`);
  console.log(`  Total Duration          : ${totalTimeSec.toFixed(2)} seconds`);
  console.log(`  Throughput (RPS)        : ${rps} req/sec`);
  console.log(`  Successful (2xx)        : ${completed} (${((completed / TOTAL_REQUESTS) * 100).toFixed(2)}%)`);
  console.log(`  Failed / Errors         : ${failed}`);
  console.log(`  Status Breakdown        : ${JSON.stringify(statusCodes)}`);
  console.log('-'.repeat(70));
  console.log(`  Latency (Avg / Mean)    : ${avg} ms`);
  console.log(`  Latency (Min)           : ${min} ms`);
  console.log(`  Latency (p50 Median)    : ${p50} ms`);
  console.log(`  Latency (p90)           : ${p90} ms`);
  console.log(`  Latency (p95)           : ${p95} ms`);
  console.log(`  Latency (p99)           : ${p99} ms`);
  console.log(`  Latency (Max)           : ${max} ms`);
  console.log('='.repeat(70));

  if (failed > 0) {
    process.exit(1);
  }
}

runLoadBenchmark().catch(err => {
  console.error('[Fatal Benchmark Error]', err);
  process.exit(1);
});
