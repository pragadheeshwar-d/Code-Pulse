import React, { useState, useEffect } from 'react';
import { Lock, Mail, Eye, EyeOff, AlertCircle, ArrowRight, RefreshCw, CheckCircle2, ShieldCheck, KeyRound } from 'lucide-react';
import { authClient, getSession, signIn, sendVerificationEmail } from '../../lib/auth-client';
import { GoogleButton } from './GoogleButton';
import { setAuthToken } from '../../services/api';
import { UserProfile } from '../../types';

interface SignInFormProps {
  onSuccess: (user: UserProfile) => void;
  onSwitchToSignUp: () => void;
  onForgotPassword: () => void;
}

export const SignInForm: React.FC<SignInFormProps> = ({
  onSuccess,
  onSwitchToSignUp,
  onForgotPassword
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Email verification required state
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  // Better Auth 2FA challenge state
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error') || params.get('error');
    if (authErr) {
      setError(authErr === 'access_denied' ? 'Google sign-in was cancelled.' : authErr);
      params.delete('auth_error');
      params.delete('error');
      const next = params.toString();
      const newUrl = `${window.location.pathname}${next ? `?${next}` : ''}`;
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);
    setResendSent(false);

    if (!email.trim() || !password) {
      setError('Please enter your email and password');
      return;
    }

    setLoading(true);

    try {
      const res = await signIn.email({
        email: email.trim(),
        password
      });

      if (res?.error) {
        const errorMsg = res.error.message || 'Invalid email or password.';
        const lowerMsg = errorMsg.toLowerCase();
        if (lowerMsg.includes('verify') || lowerMsg.includes('verification') || res.error.code === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerification(true);
          setError("Your email isn't verified yet.");
          return;
        }
        throw new Error(errorMsg);
      }

      if ((res?.data as any)?.twoFactorRedirect) {
        setTwoFactorRequired(true);
        return;
      }

      if (res?.data?.token) {
        setAuthToken(res.data.token);
      }

      if (res?.data?.user) {
        onSuccess(res.data.user as any);
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!mfaCode.trim()) {
      setError('Please enter your verification code.');
      return;
    }
    setLoading(true);
    try {
      const twoFactorApi = (authClient as any).twoFactor;
      const res = useBackupCode
        ? await twoFactorApi.verifyBackupCode({ code: mfaCode.trim(), trustDevice: false })
        : await twoFactorApi.verifyTotp({ code: mfaCode.trim(), trustDevice: false });

      if (res?.error) {
        throw new Error(res.error.message || 'Invalid verification code.');
      }

      const sess = await getSession();
      if (sess?.data?.user) {
        onSuccess(sess.data.user as any);
      } else {
        onSuccess({ email: email.trim() } as any);
      }
    } catch (err: any) {
      setError(err?.message || 'Two-factor verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim() || resending) return;
    setResending(true);
    try {
      const res = await sendVerificationEmail({
        email: email.trim(),
        callbackURL: `${window.location.origin}/verify-email?status=verified`
      });

      if (res?.error) {
        throw new Error(res.error.message);
      }

      setResendSent(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to resend verification email');
    } finally {
      setResending(false);
    }
  };

  if (twoFactorRequired) {
    return (
      <div className="space-y-5">
        <div className="text-center space-y-1">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent)]/30 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text)] tracking-tight font-sans">
            Two-Factor Verification
          </h2>
          <p className="text-xs text-[var(--muted)]">
            {useBackupCode
              ? 'Enter one of your single-use recovery backup codes.'
              : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 text-[var(--danger)] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleTwoFactorSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="signin-mfa-code" className="block text-xs font-semibold text-[var(--text)] mb-1">
              {useBackupCode ? 'Recovery Backup Code' : 'Authenticator Code'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
              <input
                id="signin-mfa-code"
                type="text"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder={useBackupCode ? 'Enter backup code' : '000000'}
                required
                className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-mono text-[var(--text)] min-h-[44px]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="liquid-btn border-chase w-full py-2.5 px-4 bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] disabled:opacity-50 text-white rounded-xl text-xs font-bold min-h-[44px]"
          >
            {loading ? 'Verifying...' : 'Verify & Sign In'}
          </button>
          <button
            type="button"
            onClick={() => {
              setUseBackupCode(!useBackupCode);
              setMfaCode('');
              setError(null);
            }}
            className="w-full text-xs text-[var(--accent)] hover:underline"
          >
            {useBackupCode ? 'Use authenticator TOTP code instead' : 'Use a recovery backup code instead'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight font-sans">
          Welcome back
        </h2>
        <p className="text-xs text-[var(--muted)] mt-1">
          Continue where you left off.
        </p>
      </div>

      {/* Google OAuth Login */}
      <GoogleButton onError={(msg) => setError(msg)} label="Continue with Google" />

      {/* Divider */}
      <div className="relative flex items-center gap-3">
        <div className="flex-1 border-t border-[var(--border)]" />
        <span className="text-[11px] font-mono text-[var(--muted)] uppercase tracking-wider">
          OR
        </span>
        <div className="flex-1 border-t border-[var(--border)]" />
      </div>

      {/* Unverified Email Alert */}
      {needsVerification ? (
        <div className="p-3.5 rounded-xl bg-[var(--warm-muted)] border border-[var(--warm)]/30 text-xs space-y-2.5 animate-fadeIn">
          <div className="flex items-start gap-2 text-[var(--warm)]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-semibold">Your email isn't verified yet.</span>
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            Please check your inbox or request a new verification link below to continue.
          </p>
          {resendSent ? (
            <div className="flex items-center gap-1.5 text-[var(--accent)] text-[11px] font-medium pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verification email sent! Check your inbox.</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resending}
              className="w-full py-2 px-3 bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[var(--text)] rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-2"
            >
              {resending ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Sending email...</span>
                </>
              ) : (
                <span>Resend verification email</span>
              )}
            </button>
          )}
        </div>
      ) : error ? (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 text-[var(--danger)] text-xs animate-shake">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[var(--text)] mb-1.5">
            Email
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
              className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold text-[var(--text)]">
              Password
            </label>
            <button
              type="button"
              onClick={onForgotPassword}
              className="text-[11px] text-[var(--muted)] hover:text-[var(--text)] hover:underline transition-colors"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
              className="glass-input w-full rounded-xl pl-10 pr-10 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="liquid-btn border-chase w-full py-2.5 px-4 bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-[0_8px_24px_rgba(79,70,229,0.28)] transition-all flex items-center justify-center gap-2 min-h-[44px]"
        >
          {loading ? (
            <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <>
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      {/* Switch to SignUp */}
      <div className="text-center pt-1 text-xs text-[var(--muted)]">
        <span>Don't have an account? </span>
        <button
          type="button"
          onClick={onSwitchToSignUp}
          className="font-semibold text-[var(--accent)] hover:underline ml-1"
        >
          Create account
        </button>
      </div>
    </div>
  );
};
