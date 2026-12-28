import React, { useState } from 'react';
import { User, Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight } from 'lucide-react';
import { signUp } from '../../lib/auth-client';
import { GoogleButton } from './GoogleButton';

interface SignUpFormProps {
  onSuccessCheckEmail: (email: string) => void;
  onSwitchToSignIn: () => void;
}

export const SignUpForm: React.FC<SignUpFormProps> = ({
  onSuccessCheckEmail,
  onSwitchToSignIn
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Full Name is required');
      return;
    }
    if (!email.trim()) {
      setError('Email address is required');
      return;
    }
    if (!password) {
      setError('Password is required');
      return;
    }
    if (password.length < 15) {
      setError('Password must be at least 15 characters');
      return;
    }
    if (password.length > 64) {
      setError('Password must be at most 64 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);

    try {
      const res = await signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
        callbackURL: `${window.location.origin}/verify-email?status=verified`
      });

      if (res?.error) {
        const msg = res.error.message || 'Failed to create account.';
        if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate') || res.error.code === 'USER_ALREADY_EXISTS') {
          throw new Error('An account with this email already exists. Please sign in instead.');
        }
        throw new Error(msg);
      }

      // Transition to "Check your email" screen
      onSuccessCheckEmail(email.trim());
    } catch (err: any) {
      setError(err?.message || 'Failed to create account. Please check your information.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-center">
        <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight font-sans">
          Create account
        </h2>
        <p className="text-xs text-[var(--muted)] mt-1">
          Start tracking your coding journey.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 text-[var(--danger)] text-xs animate-shake">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* SignUp Form */}
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-[var(--text)] mb-1">
            Name
          </label>
          <div className="relative">
            <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex Chen"
              autoComplete="name"
              required
              className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all min-h-[44px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--text)] mb-1">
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
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-[var(--text)]">
              Password
            </label>
            <span className="text-[10px] text-[var(--muted)] font-mono">15–64 chars</span>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              required
              className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all min-h-[44px]"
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

        <div>
          <label className="block text-xs font-semibold text-[var(--text)] mb-1">
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              required
              className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all min-h-[44px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="liquid-btn border-chase w-full py-2.5 px-4 bg-gradient-to-r from-[#00F0FF] to-[#8A2BE2] disabled:opacity-50 text-[#050612] rounded-xl text-xs font-bold shadow-[0_0_24px_rgba(0,240,255,0.3)] transition-all flex items-center justify-center gap-2 min-h-[44px] mt-2"
        >
          {loading ? (
            <span className="inline-block w-4 h-4 border-2 border-[var(--on-primary)]/30 border-t-[var(--on-primary)] rounded-full animate-spin" />
          ) : (
            <>
              <span>Create Account</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      {/* Divider */}
      <div className="relative flex items-center justify-center">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[var(--border)]" />
        </div>
        <span className="relative px-3 bg-[var(--surface)] text-[11px] font-mono text-[var(--muted)] uppercase tracking-wider">
          OR
        </span>
      </div>

      {/* Google OAuth SignUp */}
      <GoogleButton onError={(msg) => setError(msg)} label="Continue with Google" />

      {/* Switch to SignIn */}
      <div className="text-center pt-1 text-xs text-[var(--muted)]">
        <span>Already have an account? </span>
        <button
          type="button"
          onClick={onSwitchToSignIn}
          className="font-semibold text-[var(--accent)] hover:underline ml-1"
        >
          Sign in
        </button>
      </div>
    </div>
  );
};
