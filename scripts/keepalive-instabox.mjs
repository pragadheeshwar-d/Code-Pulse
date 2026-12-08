#!/usr/bin/env node
/**
 * CodePulse Instabox.sh Keep-Alive & Auto-Resume Script
 *
 * Pings the public Instabox.sh HTTPS /health endpoint on a schedule so the
 * micro-VM stays active (or wakes/resumes sub-secondly if suspended).
 *
 * Usage:
 *   # Continuous loop (every 15 minutes by default):
 *   node scripts/keepalive-instabox.mjs
 *
 *   # Custom URL / interval (minutes):
 *   node scripts/keepalive-instabox.mjs --url https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech/health --interval-min 15
 *
 *   # Single ping (for Windows Task Scheduler / Linux cron):
 *   node scripts/keepalive-instabox.mjs --once
 */

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};

const TARGET_URL =
  getArg('--url', process.env.KEEPALIVE_URL) ||
  'https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech/health';
const INTERVAL_MIN = Math.max(1, Number(getArg('--interval-min', process.env.KEEPALIVE_INTERVAL_MIN || 15)));
const RUN_ONCE = args.includes('--once');
const TIMEOUT_MS = 15000;
const MAX_RETRIES = 2;

async function pingOnce(attempt = 1) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = Date.now();

  try {
    const res = await fetch(TARGET_URL, {
      method: 'GET',
      headers: { 'User-Agent': 'CodePulse-KeepAlive/1.0' },
      signal: controller.signal
    });
    const elapsed = Date.now() - started;

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }

    const body = await res.json().catch(() => ({}));
    console.log(
      `[${new Date().toISOString()}] OK (${res.status}) in ${elapsed}ms | status=${body.status || 'ok'} uptime=${body.uptime ?? 'n/a'}s`
    );
    return true;
  } catch (err) {
    const elapsed = Date.now() - started;
    console.warn(
      `[${new Date().toISOString()}] Attempt ${attempt} failed after ${elapsed}ms: ${err.message}`
    );
    if (attempt <= MAX_RETRIES) {
      // Short backoff allows Instabox.sh to finish waking from suspend if cold
      await new Promise((r) => setTimeout(r, 3000 * attempt));
      return pingOnce(attempt + 1);
    }
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  console.log(`[KeepAlive] Target: ${TARGET_URL} | Mode: ${RUN_ONCE ? 'once' : `every ${INTERVAL_MIN}m`}`);

  const ok = await pingOnce();
  if (RUN_ONCE) {
    process.exit(ok ? 0 : 1);
  }

  const intervalMs = INTERVAL_MIN * 60 * 1000;
  const timer = setInterval(() => {
    pingOnce().catch((err) => {
      console.error(`[${new Date().toISOString()}] Unexpected keep-alive error:`, err.message);
    });
  }, intervalMs);

  const shutdown = () => {
    console.log('\n[KeepAlive] Stopping...');
    clearInterval(timer);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
