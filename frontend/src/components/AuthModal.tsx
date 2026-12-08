import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, Zap, Activity } from 'lucide-react';
import { UserProfile } from '../types';
import { Logo } from './Logo';
import { PlatformIcon } from './PlatformIcon';
import { AnimatedAuthBackground } from './AnimatedAuthBackground';
import { SignInForm } from './auth/SignInForm';
import { SignUpForm } from './auth/SignUpForm';
import { CheckEmailView } from './auth/CheckEmailView';
import { ForgotPasswordForm } from './auth/ForgotPasswordForm';
import { ResetPasswordForm } from './auth/ResetPasswordForm';
import { VerifyEmailLanding } from './auth/VerifyEmailLanding';

export type AuthView =
  | 'signin'
  | 'signup'
  | 'check-email'
  | 'forgot-password'
  | 'reset-password'
  | 'verify-email';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserProfile) => void;
  allowClose?: boolean;
  initialView?: AuthView;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  allowClose = true,
  initialView = 'signin'
}) => {
  const [view, setView] = useState<AuthView>(initialView);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);

  // Parse URL query / hash on mount to detect deep links (e.g. /reset-password?token=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const pathname = window.location.pathname;
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    const status = urlParams.get('status');

    if (pathname.includes('reset-password') || urlParams.has('token') && pathname.includes('reset')) {
      setView('reset-password');
      if (token) setResetToken(token);
    } else if (pathname.includes('verify-email') || urlParams.has('status') || (urlParams.has('token') && !pathname.includes('reset'))) {
      setView('verify-email');
      if (token) setVerifyToken(token);
      if (status) setVerifyStatus(status);
    } else if (pathname.includes('signup')) {
      setView('signup');
    } else if (pathname.includes('forgot-password')) {
      setView('forgot-password');
    }
  }, []);

  if (!isOpen) return null;

  return (
    <div
      className={`min-h-screen min-h-[100dvh] w-full ${
        allowClose
          ? 'fixed inset-0 z-50 overflow-y-auto touch-scroll flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#040510]/75 backdrop-blur-xl'
          : 'bg-transparent flex items-center justify-center p-4 sm:p-6 lg:p-12 relative overflow-x-hidden'
      }`}
    >
      {/* Animated Matrix/Neural Background Canvas */}
      <AnimatedAuthBackground />

      {/* Main Container */}
      <div
        className={`w-full relative z-10 ${
          allowClose
            ? 'max-w-md glass-panel border-t sm:border border-white/15 rounded-t-2xl sm:rounded-2xl p-5 sm:p-8 shadow-2xl my-auto safe-bottom'
            : 'max-w-6xl mx-auto'
        }`}
      >
        {/* Close Button (if modal allows close) */}
        {allowClose && (
          <button
            onClick={onClose}
            aria-label="Close authentication screen"
            className="absolute top-4 right-4 p-2 rounded-xl text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] transition min-w-[44px] min-h-[44px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* Layout: Split-screen Grid on Fullscreen Auth, Single Card on Floating Modal */}
        <div className={!allowClose ? 'grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center justify-between' : 'w-full'}>
          {/* Left Column: Hero Showcase (Visible on fullscreen Auth page) */}
          {!allowClose && (
            <div className="lg:col-span-7 space-y-6 lg:pr-6 text-left">
              <Logo size="md" showVersion={true} showSubtitle={true} />

              <div className="space-y-3 pt-2">
                <h1 className="text-3xl sm:text-4xl xl:text-5xl font-extrabold text-[var(--text)] tracking-tight leading-[1.15]">
                  Every contest. Every streak.<br />
                  <span className="text-[var(--accent)]">One dashboard.</span>
                </h1>
                <p className="text-xs sm:text-sm text-[var(--muted)] leading-relaxed max-w-lg">
                  CodePulse connects your competitive programming metrics across LeetCode, Codeforces, CodeChef, and GeeksforGeeks into a single production intelligence suite.
                </p>
              </div>

              {/* Feature Highlights List */}
              <div className="space-y-4 pt-4 border-t border-[var(--border)] max-w-lg">
                <div className="flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5 shadow-sm">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text)] uppercase tracking-wider font-mono">MULTI-PLATFORM SYNC</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">Link your handles once and monitor ratings and solves side by side.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5 shadow-sm">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text)] uppercase tracking-wider font-mono">52-WEEK ACTIVITY HEATMAP</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">Visualize your problem-solving frequency and maintain continuous streaks.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5 shadow-sm">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text)] uppercase tracking-wider font-mono">ENTERPRISE SECURITY</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">Google OAuth, Resend email verification, and Argon2/bcrypt hardened sessions.</p>
                  </div>
                </div>
              </div>

              {/* Platform Badges */}
              <div className="pt-4 flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] font-mono font-medium text-[var(--accent)] uppercase mr-1">SUPPORTED:</span>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)] shadow-xs">
                  <PlatformIcon platform="leetcode" className="w-4 h-4" />
                  <span className="text-xs font-semibold">LeetCode</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)] shadow-xs">
                  <PlatformIcon platform="codeforces" className="w-4 h-4" />
                  <span className="text-xs font-semibold">Codeforces</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)] shadow-xs">
                  <PlatformIcon platform="codechef" className="w-4 h-4" />
                  <span className="text-xs font-semibold">CodeChef</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)] shadow-xs">
                  <PlatformIcon platform="geeksforgeeks" className="w-4 h-4" />
                  <span className="text-xs font-semibold">GFG</span>
                </div>
              </div>
            </div>
          )}

          {/* Right Column / Form Container */}
          <div className={!allowClose ? 'lg:col-span-5 w-full max-w-[440px] mx-auto' : 'w-full'}>
            <div className="glass-panel rounded-2xl p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.6)] relative antigravity-float-subtle float-delay-2">
              {allowClose && (
                <div className="text-center mb-5">
                  <Logo size="md" showVersion={false} showSubtitle={false} className="justify-center mb-2" />
                </div>
              )}

              {/* View Router */}
              {view === 'signin' && (
                <SignInForm
                  onSuccess={(user) => {
                    onSuccess(user);
                    if (allowClose) onClose();
                  }}
                  onSwitchToSignUp={() => setView('signup')}
                  onForgotPassword={() => setView('forgot-password')}
                />
              )}

              {view === 'signup' && (
                <SignUpForm
                  onSuccessCheckEmail={(email) => {
                    setRegisteredEmail(email);
                    setView('check-email');
                  }}
                  onSwitchToSignIn={() => setView('signin')}
                />
              )}

              {view === 'check-email' && (
                <CheckEmailView
                  email={registeredEmail}
                  onBackToLogin={() => setView('signin')}
                />
              )}

              {view === 'forgot-password' && (
                <ForgotPasswordForm
                  onBackToLogin={() => setView('signin')}
                />
              )}

              {view === 'reset-password' && (
                <ResetPasswordForm
                  token={resetToken || ''}
                  onSuccess={() => setView('signin')}
                />
              )}

              {view === 'verify-email' && (
                <VerifyEmailLanding
                  token={verifyToken}
                  status={verifyStatus}
                  onSuccess={() => {
                    // Refresh window to load verified user session
                    window.location.href = '/';
                  }}
                  onBackToLogin={() => setView('signin')}
                />
              )}

              {/* Footer Security Badge */}
              <div className="mt-6 pt-4 border-t border-[var(--border)] text-center flex items-center justify-center gap-1.5 text-[11px] text-[var(--muted)] font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>Protected by Better Auth & Resend</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
