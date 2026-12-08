import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';

const realFetch = globalThis.fetch;

describe('Integration Tests: API Endpoints & State Integrity', () => {
  let app: any;

  const createSession = async (port: number) => {
    const uniqueEmail = `dev_${Date.now()}_${Math.random().toString(36).slice(2)}@example.com`;
    const response = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Developer',
        email: uniqueEmail,
        password: 'secure-password'
      })
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    return { Authorization: `Bearer ${body.data.token}` };
  };

  beforeEach(() => {
    process.env.DATABASE_PATH = ':memory:';
    initializeDatabase();
    const db = getDb();
    try {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('DELETE FROM users WHERE id != "user_default";');
      db.exec('DELETE FROM "user";');
      db.exec('DELETE FROM "session";');
      db.exec('DELETE FROM "account";');
      db.exec('DELETE FROM "verification";');
      db.exec('PRAGMA foreign_keys = ON;');
    } catch {}
    app = createApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    closeDb();
  });

  it('GET /api/health: returns ok status and timestamp', async () => {
    // Test with in-process fetch or request
    const server = app.listen(0);
    const port = server.address().port;

    const res = await fetch(`http://localhost:${port}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.timestamp).toBeDefined();

    server.close();
  });

  it('GET /api/platforms: returns all 5 platforms in disconnected state when empty', async () => {
    const server = app.listen(0);
    const port = server.address().port;
    const authorization = await createSession(port);

    const res = await fetch(`http://localhost:${port}/api/platforms`, { headers: authorization });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.length).toBe(5);

    const leetcode = json.data.find((p: any) => p.platform === 'leetcode');
    const atcoder = json.data.find((p: any) => p.platform === 'atcoder');
    expect(leetcode).toBeDefined();
    expect(leetcode.connected).toBe(false);
    expect(leetcode.username).toBeNull();
    expect(leetcode.stats).toBeNull();
    expect(atcoder).toBeDefined();
    expect(atcoder.connected).toBe(false);
    expect(atcoder.stats).toBeNull();

    server.close();
  });

  it('POST /api/goals & GET /api/goals: creates and retrieves a goal with calculated fields', async () => {
    const server = app.listen(0);
    const port = server.address().port;
    const authorization = await createSession(port);

    const createRes = await fetch(`http://localhost:${port}/api/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorization },
      body: JSON.stringify({
        title: 'Master Trees & Graphs',
        goal_type: 'problems_solved',
        target: 20,
        platform: 'leetcode',
        start_date: '2026-09-01',
        end_date: '2026-10-31'
      })
    });
    expect(createRes.status).toBe(200);
    const createData = await createRes.json();
    expect(createData.success).toBe(true);
    expect(createData.data.title).toBe('Master Trees & Graphs');
    expect(createData.data.current).toBe(0);
    expect(createData.data.progress_percentage).toBe(0);

    const getRes = await fetch(`http://localhost:${port}/api/goals`, { headers: authorization });
    const getData = await getRes.json();
    expect(getData.data.length).toBe(1);
    expect(getData.data[0].id).toBe(createData.data.id);

    server.close();
  });

  it('POST /api/platforms/connect: rejects invalid platform name with 400', async () => {
    const server = app.listen(0);
    const port = server.address().port;
    const authorization = await createSession(port);

    const res = await fetch(`http://localhost:${port}/api/platforms/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorization },
      body: JSON.stringify({
        platform: 'hackerrank_unsupported',
        username: 'someone'
      })
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);

    server.close();
  });

  it('requires authentication for protected user endpoints', async () => {
    const server = app.listen(0);
    const port = server.address().port;

    const res = await fetch(`http://localhost:${port}/api/auth/me`);
    expect(res.status).toBe(401);

    server.close();
  });

  it('enforces authentication on mutating endpoints', async () => {
    const server = app.listen(0);
    const port = server.address().port;

    // Unauthenticated PATCH /api/profile
    const patchProfile = await fetch(`http://localhost:${port}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ headline: 'Hacked' })
    });
    expect(patchProfile.status).toBe(401);

    // Unauthenticated POST /api/platforms/connect
    const postConnect = await fetch(`http://localhost:${port}/api/platforms/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'leetcode', username: 'anon' })
    });
    expect(postConnect.status).toBe(401);

    // Unauthenticated POST /api/sync
    const postSync = await fetch(`http://localhost:${port}/api/sync`, {
      method: 'POST'
    });
    expect(postSync.status).toBe(401);

    // Unauthenticated POST /api/goals
    const postGoal = await fetch(`http://localhost:${port}/api/goals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Anon Goal', goal_type: 'problems_solved', target: 10, start_date: '2026-01-01', end_date: '2026-02-01' })
    });
    expect(postGoal.status).toBe(401);

    server.close();
  });

  it('persists GitHub handle via POST /api/github/connect and deletes via DELETE /api/github', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://api.github.com/users/')) {
        const handle = decodeURIComponent(url.replace('https://api.github.com/users/', ''));
        return new Response(
          JSON.stringify({
            login: handle,
            html_url: `https://github.com/${handle}`,
            public_repos: 5,
            followers: 50,
            following: 1,
            public_gists: 0,
            avatar_url: `https://avatars.githubusercontent.com/${handle}`,
            bio: null
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return realFetch(input, init);
    });

    const server = app.listen(0);
    const port = server.address().port;
    const authorization = await createSession(port);

    // Test connecting GitHub handle with invalid handle
    const invalidRes = await fetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorization },
      body: JSON.stringify({ username: '   ' })
    });
    expect(invalidRes.status).toBe(400);

    // Connect valid handle (torvalds)
    const connectRes = await fetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorization },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(connectRes.status).toBe(200);
    const connectData = await connectRes.json();
    expect(connectData.success).toBe(true);
    expect(connectData.data.connected).toBe(true);
    expect(connectData.data.username.toLowerCase()).toBe('torvalds');

    // Query status without passing query param
    const statusRes = await fetch(`http://localhost:${port}/api/github`, {
      headers: authorization
    });
    expect(statusRes.status).toBe(200);
    const statusData = await statusRes.json();
    expect(statusData.success).toBe(true);
    expect(statusData.data.connected).toBe(true);
    expect(statusData.data.username.toLowerCase()).toBe('torvalds');

    // Disconnect GitHub
    const deleteRes = await fetch(`http://localhost:${port}/api/github`, {
      method: 'DELETE',
      headers: authorization
    });
    expect(deleteRes.status).toBe(200);
    const deleteData = await deleteRes.json();
    expect(deleteData.success).toBe(true);
    expect(deleteData.data.disconnected).toBe(true);

    // Query status again - should now be disconnected
    const disconnectedStatus = await fetch(`http://localhost:${port}/api/github`, {
      headers: authorization
    });
    const disconnData = await disconnectedStatus.json();
    expect(disconnData.data.connected).toBe(false);

    server.close();
  }, 20000);
});
