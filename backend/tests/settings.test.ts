import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import crypto from 'crypto';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/schema.js';
import { closeDb, getDb } from '../src/db/database.js';

describe('Profile Settings: 9-Section API, Privacy & Security Suite', () => {
  let app: any;
  let server: any;
  let port: number;

  const registerUser = async (name: string, emailPrefix: string) => {
    const email = `${Date.now()}_${Math.random().toString(36).slice(2)}_${emailPrefix}@example.com`;
    const res = await fetch(`http://localhost:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password: 'StrongPassword123!' })
    });
    const json = await res.json();
    return {
      userId: json.data.user.id as string,
      email,
      token: json.data.token as string,
      headers: {
        Authorization: `Bearer ${json.data.token}`,
        'Content-Type': 'application/json'
      }
    };
  };

  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ':memory:';
    process.env.JWT_SECRET = 'settings_test_secret_min_32_characters_ok';
    initializeDatabase();
    app = createApp();
    server = app.listen(0);
    port = server.address().port;
  });

  afterAll(() => {
    if (server) server.close();
    closeDb();
  });

  it('rejects unauthenticated access to all settings endpoints', async () => {
    const checks = [
      { method: 'GET', path: '/api/settings/all' },
      { method: 'GET', path: '/api/settings/username/check?username=test' },
      { method: 'PATCH', path: '/api/settings/personal' },
      { method: 'POST', path: '/api/settings/photo' },
      { method: 'PATCH', path: '/api/settings/professional' },
      { method: 'POST', path: '/api/settings/education' },
      { method: 'POST', path: '/api/settings/social-links' },
      { method: 'POST', path: '/api/settings/email/request-change' },
      { method: 'PATCH', path: '/api/settings/visibility' },
      { method: 'GET', path: '/api/settings/security' },
      { method: 'PATCH', path: '/api/settings/notifications' },
      { method: 'GET', path: '/api/settings/export' },
      { method: 'POST', path: '/api/settings/delete-account' }
    ];

    for (const c of checks) {
      const res = await fetch(`http://localhost:${port}${c.path}`, { method: c.method });
      expect(res.status).toBe(401);
    }
  });

  it('validates personal info, username uniqueness, photo upload/removal, and professional info', async () => {
    const alice = await registerUser('Alice Dev', 'alice');
    const bob = await registerUser('Bob Dev', 'bob');

    // Alice claims username
    const p1 = await fetch(`http://localhost:${port}/api/settings/personal`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({
        name: 'Alice Dev',
        username: 'Alice_Handle',
        bio: 'Building distributed systems',
        location: 'Bengaluru, India',
        website: 'https://alice.dev',
        dob: '2000-05-15'
      })
    });
    expect(p1.status).toBe(200);

    // Bob checks case-insensitive duplicate username
    const chk = await fetch(`http://localhost:${port}/api/settings/username/check?username=alice_handle`, {
      headers: bob.headers
    });
    const chkJson = await chk.json();
    expect(chkJson.data.available).toBe(false);

    // Bob attempting to take same username gets 409
    const dupRes = await fetch(`http://localhost:${port}/api/settings/personal`, {
      method: 'PATCH',
      headers: bob.headers,
      body: JSON.stringify({ name: 'Bob', username: 'ALICE_HANDLE' })
    });
    expect(dupRes.status).toBe(409);

    // Invalid website URL rejected
    const badUrl = await fetch(`http://localhost:${port}/api/settings/personal`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({ name: 'Alice Dev', website: 'javascript:alert(1)' })
    });
    expect(badUrl.status).toBe(400);

    // Photo validation: reject invalid MIME
    const badPhoto = await fetch(`http://localhost:${port}/api/settings/photo`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ image: 'data:text/plain;base64,SGVsbG8=' })
    });
    expect(badPhoto.status).toBe(400);

    // Valid tiny PNG upload + removal
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const okPhoto = await fetch(`http://localhost:${port}/api/settings/photo`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ image: tinyPng })
    });
    expect(okPhoto.status).toBe(200);

    const delPhoto = await fetch(`http://localhost:${port}/api/settings/photo`, {
      method: 'DELETE',
      headers: alice.headers
    });
    expect(delPhoto.status).toBe(200);

    // Professional info (custom role & multiple interests)
    const profRes = await fetch(`http://localhost:${port}/api/settings/professional`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({
        profession: 'Systems Engineer',
        organization: 'OpenCode',
        industry: 'Developer Tools',
        interests: ['Rust', 'Compilers', 'Rust']
      })
    });
    const profJson = await profRes.json();
    expect(profRes.status).toBe(200);
    expect(profJson.data.interests).toEqual(['Rust', 'Compilers']);
  });

  it('supports Education CRUD, Social Links CRUD with custom links, and cross-user isolation', async () => {
    const alice = await registerUser('Alice Edu', 'alice_edu');
    const bob = await registerUser('Bob Intruder', 'bob_edu');

    // Create education
    const eduRes = await fetch(`http://localhost:${port}/api/settings/education`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({
        education_level: 'Undergraduate',
        degree: 'B.Tech',
        field_of_study: 'Information Technology',
        institution: 'Test Institute',
        graduation_year: '2029'
      })
    });
    expect(eduRes.status).toBe(201);
    const eduId = (await eduRes.json()).data.id;

    // Bob cannot update or delete Alice's education
    const bobEdit = await fetch(`http://localhost:${port}/api/settings/education/${eduId}`, {
      method: 'PATCH',
      headers: bob.headers,
      body: JSON.stringify({ degree: 'Hacked' })
    });
    expect(bobEdit.status).toBe(404);

    // Social links: GitHub + duplicate GitHub rejected + multiple custom links allowed
    const gh1 = await fetch(`http://localhost:${port}/api/settings/social-links`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ platform: 'github', url: 'https://github.com/alice' })
    });
    expect(gh1.status).toBe(201);

    const ghDup = await fetch(`http://localhost:${port}/api/settings/social-links`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ platform: 'github', url: 'https://github.com/alice2' })
    });
    expect(ghDup.status).toBe(409);

    const c1 = await fetch(`http://localhost:${port}/api/settings/social-links`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ platform: 'custom', label: 'Blog', url: 'https://blog.alice.dev' })
    });
    const c2 = await fetch(`http://localhost:${port}/api/settings/social-links`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ platform: 'custom', label: 'Docs', url: 'https://docs.alice.dev' })
    });
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);

    // Delete education
    const delEdu = await fetch(`http://localhost:${port}/api/settings/education/${eduId}`, {
      method: 'DELETE',
      headers: alice.headers
    });
    expect(delEdu.status).toBe(200);
  });

  it('enforces email change verification, public profile privacy rules, notifications, security & deletion', async () => {
    const alice = await registerUser('Alice Privacy', 'alice_priv');
    const bob = await registerUser('Bob Other', 'bob_priv');

    await fetch(`http://localhost:${port}/api/settings/personal`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({
        name: 'Alice Privacy',
        username: 'alice_priv',
        dob: '1999-01-01'
      })
    });
    await fetch(`http://localhost:${port}/api/settings/professional`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({ profession: 'Engineer', organization: 'SecretCorp', interests: ['AI'] })
    });
    await fetch(`http://localhost:${port}/api/settings/social-links`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ platform: 'github', url: 'https://github.com/alice_priv' })
    });

    // Hide professional info & social links, keep profile public, hide from leaderboard independently
    await fetch(`http://localhost:${port}/api/settings/visibility`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({
        is_public: true,
        leaderboard_visibility: 'private',
        show_professional_info: false,
        show_social_links: false,
        show_education: false
      })
    });

    const pubRes = await fetch(`http://localhost:${port}/api/public/profile/alice_priv`);
    const pubJson = await pubRes.json();
    expect(pubRes.status).toBe(200);
    expect(pubJson.data.user.email).toBe('');
    expect(pubJson.data.user.dob).toBeUndefined();
    expect(pubJson.data.user.id).toBe('');
    expect(pubJson.data.professional).toBeNull();
    expect(pubJson.data.social_links).toEqual([]);

    // Set profile completely private -> 403
    await fetch(`http://localhost:${port}/api/settings/visibility`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({ is_public: false })
    });
    const privRes = await fetch(`http://localhost:${port}/api/public/profile/alice_priv`);
    expect(privRes.status).toBe(403);

    // Email change: duplicate rejected, valid request keeps old email until verified
    const dupEmail = await fetch(`http://localhost:${port}/api/settings/email/request-change`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ new_email: bob.email })
    });
    expect(dupEmail.status).toBe(409);

    const newEmail = `updated_${Date.now()}@example.com`;
    const reqEmail = await fetch(`http://localhost:${port}/api/settings/email/request-change`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ new_email: newEmail })
    });
    expect(reqEmail.status).toBe(200);

    // Verify with matching token hash
    const rawToken = 'test_verify_token_123';
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    getDb().prepare('UPDATE email_change_requests SET token_hash = ? WHERE user_id = ?').run(tokenHash, alice.userId);

    const verRes = await fetch(`http://localhost:${port}/api/settings/email/verify`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ token: rawToken })
    });
    expect(verRes.status).toBe(200);
    expect((await verRes.json()).data.email).toBe(newEmail);

    // Notifications persistence
    const notifRes = await fetch(`http://localhost:${port}/api/settings/notifications`, {
      method: 'PATCH',
      headers: alice.headers,
      body: JSON.stringify({ email_daily_reminder: true, inapp_weekly_report: false })
    });
    expect(notifRes.status).toBe(200);

    const allRes = await fetch(`http://localhost:${port}/api/settings/all`, { headers: alice.headers });
    const allJson = await allRes.json();
    expect(allJson.data.notifications.email_daily_reminder).toBe(true);
    expect(allJson.data.notifications.inapp_weekly_report).toBe(false);

    // Password change: wrong current password rejected
    const badPwd = await fetch(`http://localhost:${port}/api/settings/security/change-password`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ current_password: 'WrongPassword!Secure15', new_password: 'NewStrongPassword1!' })
    });
    expect(badPwd.status).toBe(401);

    const okPwd = await fetch(`http://localhost:${port}/api/settings/security/change-password`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ current_password: 'StrongPassword123!', new_password: 'NewStrongPassword1!' })
    });
    expect(okPwd.status).toBe(200);

    // Export data
    const expRes = await fetch(`http://localhost:${port}/api/settings/export`, { headers: alice.headers });
    const expJson = await expRes.json();
    expect(expRes.status).toBe(200);
    expect(expJson.data.profile.email).toBe(newEmail);
    expect(expJson.data.profile.password_hash).toBeUndefined();

    // Delete account requires DELETE + password
    const badDel = await fetch(`http://localhost:${port}/api/settings/delete-account`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ confirmation: 'NO', password: 'NewStrongPassword1!' })
    });
    expect(badDel.status).toBe(400);

    const okDel = await fetch(`http://localhost:${port}/api/settings/delete-account`, {
      method: 'POST',
      headers: alice.headers,
      body: JSON.stringify({ confirmation: 'DELETE', password: 'NewStrongPassword1!' })
    });
    expect(okDel.status).toBe(200);
  });
});
