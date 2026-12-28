// Deterministic test environment isolation guard
process.env.NODE_ENV = 'test';
process.env.ENABLE_AUTO_SYNC = 'false';

if (process.env.DATABASE_URL && /\.neon\.tech/i.test(process.env.DATABASE_URL)) {
  throw new Error('[TestIsolationError] Production Neon DATABASE_URL is forbidden in automated tests.');
}

delete process.env.BREVO_API_KEY;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;
