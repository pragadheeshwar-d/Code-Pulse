import React, { useState, useEffect } from 'react';
import { CheckCircle2, AlertCircle, RefreshCw, ArrowRight, ArrowLeft } from 'lucide-react';
import { verifyEmail, sendVerificationEmail } from '../../lib/auth-client';

interface VerifyEmailLandingProps {
  token?: string | null;
  status?: string | null;
  onSuccess: () => void;
  onBackToLogin: () => void;
}

export const VerifyEmailLanding: React.FC<VerifyEmailLandingProps> = ({
  token,
  status,
  onSuccess,
  onBackToLogin
}) => {
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(status === 'verified' || status === 'success');
  const [error, setError] = useState<string | null>(null);
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  useEffect(() => {
    if (verified) return;

    if (token) {
      setVerifying(true);
      setError(null);

      verifyEmail({
        token,
        callbackURL: `${window.location.origin}/verify-email?status=verified`
      })
        .then((res) => {
          if (res?.error) {
            throw new Error(res.error.message || 'This verification link is invalid or has expired.');
          }
          setVerified(true);
        })
        .catch((err: any) => {
          setError(err?.message || 'This verification link is invalid or has expired.');
        })
        .finally(() => {
          setVerifying(false);
        });
    }
  }, [token, verified]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResending(true);
    setResendSuccess(false);

    try {
      const res = await sendVerificationEmail({
        email: resendEmail.trim(),
        callbackURL: `${window.location.origin}/verify-email?status=verified`
      });

      if (res?.error) {
        throw new Error(res.error.message || 'Failed to resend verification email');
      }

      setResendSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to resend verification email');
    } finally {
      setResending(false);
    }
  };

  if (verifying) {
    return (
      <div className="space-y-6 text-center py-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shadow-sm">
          <RefreshCw className="w-7 h-7 animate-spin" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight">
            Verifying your email
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Please wait while we confirm your CodePulse account credentials...
          </p>
        </div>
      </div>
    );
  }

  if (verified) {
    return (
      <div className="space-y-6 text-center py-2">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shadow-sm">
          <CheckCircle2 className="w-7 h-7 text-[var(--accent)]" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight">
            Email Verified!
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed max-w-xs mx-auto">
            Your CodePulse account is now fully verified. You're ready to start tracking your coding journey.
          </p>
        </div>

        <button
          type="button"
          onClick={onSuccess}
          className="w-full py-2.5 px-4 bg-[var(--primary)] hover:opacity-90 text-[var(--on-primary)] rounded-xl text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2 min-h-[44px]"
        >
          <span>Continue to Dashboard</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-center">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 flex items-center justify-center text-[var(--danger)] shadow-sm">
        <AlertCircle className="w-7 h-7" />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)] tracking-tight">
          Verification link issue
        </h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed max-w-xs mx-auto">
          {error || 'This verification link has expired or is invalid.'}
        </p>
      </div>

      {resendSuccess ? (
        <div className="p-3 bg-[var(--accent-muted)] border border-[var(--accent)]/30 rounded-xl text-xs text-[var(--accent)]">
          A new verification link has been sent to {resendEmail}.
        </div>
      ) : (
        <form onSubmit={handleResend} className="space-y-3 pt-2 text-left">
          <div>
            <label className="block text-xs font-semibold text-[var(--text)] mb-1">
              Need another link? Enter your email:
            </label>
            <input
              type="email"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
              placeholder="name@example.com"
              required
              className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl px-3.5 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] min-h-[40px]"
            />
          </div>

          <button
            type="submit"
            disabled={resending}
            className="w-full py-2.5 bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[var(--text)] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px]"
          >
            {resending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <span>Resend verification email</span>}
          </button>
        </form>
      )}

      <div className="pt-2">
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>
      </div>
    </div>
  );
};
