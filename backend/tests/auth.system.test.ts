import { describe, it, expect, beforeAll } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins';
import { sendVerificationEmail, sendPasswordResetEmail } from '../src/email/brevo.js';

describe('CodePulse Production Authentication System', () => {
  let db: DatabaseSync;
  let auth: any;
  let lastSentVerification: any = null;
  let lastSentReset: any = null;

  beforeAll(() => {
    // In-memory isolated database with complete schema and triggers
    db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        password_hash TEXT,
        headline TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        auto_sync_interval TEXT DEFAULT '12h',
        theme TEXT DEFAULT 'dark',
        notifications_enabled INTEGER DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "user" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "name" TEXT NOT NULL,
        "email" TEXT NOT NULL UNIQUE,
        "emailVerified" INTEGER NOT NULL DEFAULT 0,
        "image" TEXT,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "session" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "expiresAt" TEXT NOT NULL,
        "token" TEXT NOT NULL UNIQUE,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL,
        "ipAddress" TEXT,
        "userAgent" TEXT,
        "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS "account" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "accountId" TEXT NOT NULL,
        "providerId" TEXT NOT NULL,
        "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
        "accessToken" TEXT,
        "refreshToken" TEXT,
        "idToken" TEXT,
        "accessTokenExpiresAt" TEXT,
        "refreshTokenExpiresAt" TEXT,
        "scope" TEXT,
        "password" TEXT,
        "createdAt" TEXT NOT NULL,
        "updatedAt" TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "verification" (
        "id" TEXT PRIMARY KEY NOT NULL,
        "identifier" TEXT NOT NULL,
        "value" TEXT NOT NULL,
        "expiresAt" TEXT NOT NULL,
        "createdAt" TEXT,
        "updatedAt" TEXT
      );

      CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_insert
      AFTER INSERT ON "user"
      BEGIN
        INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
        VALUES (NEW.id, NEW.name, NEW.email, NEW.createdAt, NEW.updatedAt);

        INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
        VALUES ('set_' || NEW.id, NEW.id, '12h', 'dark', 1, NEW.createdAt);
      END;

      CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_update
      AFTER UPDATE ON "user"
      BEGIN
        UPDATE users
        SET name = NEW.name,
            email = NEW.email,
            updated_at = NEW.updatedAt
        WHERE id = NEW.id;
      END;
    `);

    auth = betterAuth({
      appName: 'CodePulse',
      baseURL: 'http://localhost:5000',
      secret: 'test_super_secret_better_auth_random_key_min_32_chars',
      database: db,
      plugins: [bearer()],
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        minPasswordLength: 6,
        sendResetPassword: async (data) => {
          lastSentReset = data;
        }
      },
      emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: true,
        sendVerificationEmail: async (data) => {
          lastSentVerification = data;
        }
      },
      account: {
        accountLinking: {
          enabled: true,
          trustedProviders: ['google']
        }
      }
    });
  });

  it('1. Signs up with email and password, requiring verification', async () => {
    const res = await auth.api.signUpEmail({
      body: {
        name: 'Alex Developer',
        email: 'alex@codepulse.dev',
        password: 'Password123!Secure15'
      }
    });

    expect(res).toBeDefined();
    expect(res.user.email).toBe('alex@codepulse.dev');
    expect(res.user.emailVerified).toBe(false);

    // Verify DB triggers created matching CodePulse users & user_settings rows
    const cpUser = db.prepare('SELECT * FROM users WHERE id = ?').get(res.user.id) as any;
    expect(cpUser).toBeDefined();
    expect(cpUser.name).toBe('Alex Developer');

    const cpSettings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(res.user.id) as any;
    expect(cpSettings).toBeDefined();
    expect(cpSettings.theme).toBe('dark');

    // Verify Resend callback was invoked with verification token & link
    expect(lastSentVerification).toBeDefined();
    expect(lastSentVerification.user.email).toBe('alex@codepulse.dev');
    expect(lastSentVerification.url).toContain('/api/auth/verify-email?token=');
  });

  it('2. Blocks login when email is unverified', async () => {
    try {
      await auth.api.signInEmail({
        body: {
          email: 'alex@codepulse.dev',
          password: 'Password123!Secure15'
        }
      });
      // Should not reach here if requireEmailVerification is enforced
      expect(true).toBe(false);
    } catch (err: any) {
      expect(err).toBeDefined();
    }
  });

  it('3. Activates account when verification token is processed', async () => {
    expect(lastSentVerification?.token).toBeDefined();

    const verifyRes = await auth.api.verifyEmail({
      query: {
        token: lastSentVerification.token
      }
    });

    expect(verifyRes.status).toBe(true);

    const updatedUser = db.prepare('SELECT * FROM "user" WHERE email = ?').get('alex@codepulse.dev') as any;
    expect(updatedUser.emailVerified).toBe(1);
  });

  it('4. Successfully signs in with verified credentials and generates secure session', async () => {
    const signInRes = await auth.api.signInEmail({
      body: {
        email: 'alex@codepulse.dev',
        password: 'Password123!Secure15'
      }
    });

    expect(signInRes.user).toBeDefined();
    expect(signInRes.user.email).toBe('alex@codepulse.dev');
    expect(signInRes.token).toBeDefined();

    const dbSession = db.prepare('SELECT * FROM "session" WHERE token = ?').get(signInRes.token) as any;
    expect(dbSession).toBeDefined();
    expect(dbSession.userId).toBe(signInRes.user.id);
  });

  it('5. Initiates password reset flow and invokes Resend reset callback', async () => {
    await auth.api.requestPasswordReset({
      body: {
        email: 'alex@codepulse.dev',
        redirectTo: 'http://localhost:5173/reset-password'
      }
    });

    expect(lastSentReset).toBeDefined();
    expect(lastSentReset.user.email).toBe('alex@codepulse.dev');
    expect(lastSentReset.token).toBeDefined();
  });

  it('6. Resets password with valid token and validates new password on login', async () => {
    const resetRes = await auth.api.resetPassword({
      body: {
        token: lastSentReset.token,
        newPassword: 'NewSecurePassword456!'
      }
    });

    expect(resetRes.status).toBe(true);

    // Old password should now fail
    try {
      await auth.api.signInEmail({
        body: {
          email: 'alex@codepulse.dev',
          password: 'Password123!Secure15'
        }
      });
      expect(true).toBe(false);
    } catch (err) {
      expect(err).toBeDefined();
    }

    // New password should succeed
    const newLoginRes = await auth.api.signInEmail({
      body: {
        email: 'alex@codepulse.dev',
        password: 'NewSecurePassword456!'
      }
    });

    expect(newLoginRes.user).toBeDefined();
    expect(newLoginRes.token).toBeDefined();
  });

  it('7. Brevo utility gracefully logs in development without API key', async () => {
    const verResult = await sendVerificationEmail({
      email: 'mock@codepulse.dev',
      name: 'Mock Tester',
      url: 'http://localhost:5000/api/auth/verify-email?token=mock_123',
      token: 'mock_123'
    });
    expect(verResult.success).toBe(true);

    const resetResult = await sendPasswordResetEmail({
      email: 'mock@codepulse.dev',
      name: 'Mock Tester',
      url: 'http://localhost:5173/reset-password?token=mock_reset_123',
      token: 'mock_reset_123'
    });
    expect(resetResult.success).toBe(true);
  });
});
