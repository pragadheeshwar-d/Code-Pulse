import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';

describe('GitHub Integration: Multi-User Persistence & Isolation Tests', () => {
  let app: any;
  let server: any;
  let port: number;

  const createTestUser = async (name: string, emailBase: string) => {
    const uniqueEmail = `${Date.now()}_${Math.random().toString(36).slice(2)}_${emailBase}`;
    const res = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email: uniqueEmail, password: 'StrongPassword123!' })
    });
    const json = await res.json();
    return {
      userId: json.data?.user?.id || json.data?.userId,
      token: json.data?.token,
      headers: { Authorization: `Bearer ${json.data?.token}` }
    };
  };

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'multi_user_github_secret_min_32_chars_ok';
    initializeDatabase();
    app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  it('guarantees complete isolation of GitHub accounts across concurrent users', async () => {
    const userAlpha = await createTestUser('User Alpha', 'alpha@codepulse.dev');
    const userBeta = await createTestUser('User Beta', 'beta@codepulse.dev');
    const userGamma = await createTestUser('User Gamma', 'gamma@codepulse.dev');

    // 1. User Alpha connects torvalds
    const connectAlpha = await fetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...userAlpha.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(connectAlpha.status).toBe(200);
    const alphaConnectData = await connectAlpha.json();
    expect(alphaConnectData.data.username.toLowerCase()).toBe('torvalds');

    // 2. User Beta connects octocat
    const connectBeta = await fetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...userBeta.headers },
      body: JSON.stringify({ username: 'octocat' })
    });
    expect(connectBeta.status).toBe(200);
    const betaConnectData = await connectBeta.json();
    expect(betaConnectData.data.username.toLowerCase()).toBe('octocat');

    // 3. User Gamma has no connected GitHub account
    const resGamma = await fetch(`http://localhost:${port}/api/github`, { headers: userGamma.headers });
    const dataGamma = await resGamma.json();
    expect(dataGamma.data.connected).toBe(false);

    // 4. Verify Alpha and Beta isolation
    const checkAlpha = await fetch(`http://localhost:${port}/api/github`, { headers: userAlpha.headers });
    const dataAlpha = await checkAlpha.json();
    expect(dataAlpha.data.connected).toBe(true);
    expect(dataAlpha.data.username.toLowerCase()).toBe('torvalds');

    const checkBeta = await fetch(`http://localhost:${port}/api/github`, { headers: userBeta.headers });
    const dataBeta = await checkBeta.json();
    expect(dataBeta.data.connected).toBe(true);
    expect(dataBeta.data.username.toLowerCase()).toBe('octocat');

    // 5. Alpha disconnects their GitHub account
    const deleteAlpha = await fetch(`http://localhost:${port}/api/github`, {
      method: 'DELETE',
      headers: userAlpha.headers
    });
    expect(deleteAlpha.status).toBe(200);

    // 6. Alpha is now disconnected
    const checkAlphaPost = await fetch(`http://localhost:${port}/api/github`, { headers: userAlpha.headers });
    const dataAlphaPost = await checkAlphaPost.json();
    expect(dataAlphaPost.data.connected).toBe(false);

    // 7. CRITICAL: Beta MUST still be connected to octocat without interference
    const checkBetaPost = await fetch(`http://localhost:${port}/api/github`, { headers: userBeta.headers });
    const dataBetaPost = await checkBetaPost.json();
    expect(dataBetaPost.data.connected).toBe(true);
    expect(dataBetaPost.data.username.toLowerCase()).toBe('octocat');

    // 8. In database directly, verify only Beta's record exists in platform_accounts
    const db = getDb();
    const rows = db.prepare("SELECT user_id, username FROM platform_accounts WHERE platform = 'github'").all() as any[];
    console.log('REMAINING GITHUB ROWS:', rows);
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(userBeta.userId);
    expect(rows[0].username.toLowerCase()).toBe('octocat');
  }, 20000);
});
