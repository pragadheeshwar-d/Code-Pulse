import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';

const realFetch = globalThis.fetch;

function mockGitHubFetch(handler: (username: string) => Response | Promise<Response>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://api.github.com/users/')) {
      const username = decodeURIComponent(url.replace('https://api.github.com/users/', ''));
      return handler(username);
    }
    return realFetch(input, init);
  });
}

function makeGitHubUserResponse(login: string) {
  return new Response(
    JSON.stringify({
      login,
      html_url: `https://github.com/${login}`,
      public_repos: 10,
      followers: 100,
      following: 5,
      public_gists: 2,
      avatar_url: `https://avatars.githubusercontent.com/${login}`,
      bio: `${login} bio`
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  it('guarantees complete isolation of GitHub accounts across concurrent users', async () => {
    mockGitHubFetch((username) => makeGitHubUserResponse(username));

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

  it('enforces auth, prevents cross-user disconnect, and updates duplicate connection for same user', async () => {
    mockGitHubFetch((username) => makeGitHubUserResponse(username));

    // Unauthenticated request rejected with 401
    const unauth = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(unauth.status).toBe(401);

    const userA = await createTestUser('User A', 'usera@codepulse.dev');
    const userB = await createTestUser('User B', 'userb@codepulse.dev');

    const resA = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...userA.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(resA.status).toBe(200);

    // User B cannot delete User A's connection
    const delB = await realFetch(`http://localhost:${port}/api/github`, {
      method: 'DELETE',
      headers: userB.headers
    });
    expect(delB.status).toBe(200);

    const checkA = await realFetch(`http://localhost:${port}/api/github`, { headers: userA.headers });
    const dataA = await checkA.json();
    expect(dataA.data.connected).toBe(true);
    expect(dataA.data.username).toBe('torvalds');

    // Duplicate/re-connect for User A updates handle cleanly
    const updateA = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...userA.headers },
      body: JSON.stringify({ username: 'octocat' })
    });
    expect(updateA.status).toBe(200);
    const db = getDb();
    const rows = db.prepare("SELECT user_id, username FROM platform_accounts WHERE platform = 'github' AND user_id = ?").all(userA.userId) as any[];
    expect(rows.length).toBe(1);
    expect(rows[0].username).toBe('octocat');
  });

  it('distinguishes 404, 429 rate-limit, 403 forbidden, 502 server/network/JSON errors, and 504 timeout', async () => {
    const user = await createTestUser('Err User', 'err@codepulse.dev');

    // 1. Genuine 404
    mockGitHubFetch(() => new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }));
    const r404 = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'missing_user_xyz' })
    });
    expect(r404.status).toBe(404);

    // 2. 403 with rate-limit headers -> 429
    mockGitHubFetch(() => new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
      status: 403,
      headers: { 'X-RateLimit-Remaining': '0', 'Retry-After': '60' }
    }));
    const r429 = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(r429.status).toBe(429);
    expect(r429.headers.get('retry-after')).toBe('60');

    // 3. 403 without rate limit -> 502 (not 404)
    mockGitHubFetch(() => new Response(JSON.stringify({ message: 'Abuse detection' }), {
      status: 403,
      headers: { 'X-RateLimit-Remaining': '59' }
    }));
    const r403 = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(r403.status).toBe(502);

    // 4. 500 upstream error -> 502
    mockGitHubFetch(() => new Response('Internal Server Error', { status: 500 }));
    const r500 = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(r500.status).toBe(502);

    // 5. Network failure -> 502
    mockGitHubFetch(() => Promise.reject(new TypeError('fetch failed')));
    const rNet = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(rNet.status).toBe(502);

    // 6. Timeout (AbortError) -> 504
    mockGitHubFetch(() => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });
    const rTimeout = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(rTimeout.status).toBe(504);

    // 7. Malformed JSON -> 502
    mockGitHubFetch(() => new Response('not-json{{{', { status: 200 }));
    const rBadJson = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(rBadJson.status).toBe(502);

    // 8. Unexpected shape (missing login) -> 502
    mockGitHubFetch(() => new Response(JSON.stringify({ id: 123 }), { status: 200 }));
    const rBadShape = await realFetch(`http://localhost:${port}/api/github/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...user.headers },
      body: JSON.stringify({ username: 'torvalds' })
    });
    expect(rBadShape.status).toBe(502);
  });
});
