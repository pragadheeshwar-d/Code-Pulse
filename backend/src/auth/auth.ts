import dotenv from 'dotenv';
import path from 'path';
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins';
import { getDb } from '../db/database.js';
import { postgresAdapter } from '../db/adapter/postgres.adapter.js';
import { createFencedAuthPool } from '../db/postgres-fencing.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../email/brevo.js';

function resolveAuthDatabase() {
  const isSqliteTestFixture =
    (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') &&
    Boolean(process.env.DATABASE_PATH) &&
    process.env.DB_DIALECT !== 'postgres';
  if (!isSqliteTestFixture && (process.env.DATABASE_URL || process.env.DB_DIALECT === 'postgres')) {
    return createFencedAuthPool(postgresAdapter.getPool());
  }
  return getDb();
}

const isProduction = process.env.NODE_ENV === 'production';
const backendUrl = process.env.BETTER_AUTH_URL || process.env.BACKEND_URL || 'http://localhost:5000';
const frontendUrl = process.env.FRONTEND_URL || process.env.CORS_ORIGIN || 'http://localhost:5173';
function resolveAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET || process.env.SESSION_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    if (isProduction) {
      throw new Error('[Security Exception] Missing mandatory BETTER_AUTH_SECRET in production runtime environment.');
    }
    console.warn('[Security Warning] BETTER_AUTH_SECRET not configured. Using development secret key.');
    return 'codepulse_dev_ephemeral_auth_secret_min_32_chars_ok';
  }
  if (isProduction && secret.length < 32) {
    throw new Error('[Security Exception] BETTER_AUTH_SECRET must be at least 32 characters in production.');
  }
  return secret;
}

const authSecret = resolveAuthSecret();

const extraCorsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const trustedOrigins = Array.from(
  new Set([
    frontendUrl,
    backendUrl,
    ...extraCorsOrigins,
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:3000'
  ].filter(Boolean) as string[])
);

export const auth = betterAuth({
  appName: 'CodePulse',
  baseURL: backendUrl,
  secret: authSecret,
  database: resolveAuthDatabase(),
  plugins: [
    bearer()
  ],
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 6,
    sendResetPassword: async ({ user, url, token }) => {
      // Direct user to the frontend reset password screen with their token
      const resetLink = `${frontendUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
      await sendPasswordResetEmail({
        email: user.email,
        name: user.name,
        url: resetLink,
        token
      });
    }
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token }) => {
      // Ensure the verification redirect points to the frontend verification landing page
      let verificationUrl = url;
      try {
        const parsed = new URL(url);
        parsed.searchParams.set('callbackURL', `${frontendUrl.replace(/\/$/, '')}/verify-email?status=verified`);
        verificationUrl = parsed.toString();
      } catch {
        verificationUrl = `${backendUrl}/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(frontendUrl + '/verify-email?status=verified')}`;
      }

      await sendVerificationEmail({
        email: user.email,
        name: user.name,
        url: verificationUrl,
        token
      });
    }
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET
      }
    } : {})
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ['google']
    }
  },
  advanced: {
    useSecureCookies: isProduction,
    defaultCookieAttributes: {
      sameSite: isProduction ? 'none' : 'lax',
      secure: isProduction,
      httpOnly: true
    }
  }
});
