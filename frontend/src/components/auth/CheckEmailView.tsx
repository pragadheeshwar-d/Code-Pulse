import React, { useState, useEffect } from 'react';
import { Mail, ArrowLeft, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { sendVerificationEmail } from '../../lib/auth-client';

interface CheckEmailViewProps {
  email: string;
  onBackToLogin: () => void;
}

export const CheckEmailView: React.FC<CheckEmailViewProps> = ({ email, onBackToLogin }) => {
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError(null);
    setResending(true);
    setResendSuccess(false);

    try {
      const res = await sendVerificationEmail({
        email,
        callbackURL: `${window.location.origin}/verify-email?status=verified`
      });

      if (res?.error) {
        throw new Error(res.error.message || 'Failed to resend verification email');
      }

      setResendSuccess(true);
      setCooldown(60);
      setTimeout(() => setResendSuccess(false), 8000);
    } catch (err: any) {
      setError(err?.message || 'Failed to send verification email. Please try again.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6 text-center">
      {/* Icon */}
      <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shadow-sm">
        <Mail className="w-7 h-7" />
      </div>

      {/* Header */}
      <div className="space-y-1.5">
        <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight">
          Check your email
        </h2>
        <p className="text-xs text-[var(--muted)]">
          We've sent a verification link to:
        </p>
        <p className="text-xs font-mono font-semibold text-[var(--text)] px-3 py-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg inline-block break-all max-w-full">
          {email}
        </p>
      </div>

      <p className="text-xs text-[var(--muted)] leading-relaxed max-w-xs mx-auto">
        Please click the link in the email to activate your CodePulse account and access your dashboard.
      </p>

      {/* Alerts */}
      {resendSuccess && (
        <div className="flex items-center justify-center gap-2 p-3 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent)]/30 text-[var(--accent)] text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>New verification link dispatched!</span>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-center gap-2 p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 text-[var(--danger)] text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Actions */}
      <div className="space-y-3 pt-2">
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
          className="w-full py-2.5 px-4 bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[var(--text)] rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
        >
          {resending ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Sending verification email...</span>
            </>
          ) : cooldown > 0 ? (
            <span>Resend available in {cooldown}s</span>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Resend verification email</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>
      </div>
    </div>
  );
};
