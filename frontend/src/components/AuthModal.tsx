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
import { ThemeToggle } from './ThemeToggle';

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
          : 'bg-[var(--bg)] flex items-center justify-center p-4 sm:p-6 lg:p-12 relative overflow-x-hidden'
      }`}
    >
      {/* Animated Matrix/Neural Background Canvas */}
      <AnimatedAuthBackground />

      {/* Theme Toggle on Fullscreen Auth */}
      {!allowClose && (
        <div className="fixed top-4 right-4 z-20">
          <ThemeToggle />
        </div>
      )}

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
          {/* Left Column: Minimal, Bold Hero (ONLY Logo + CodePulse + Track. Compete. Grow.) */}
          {!allowClose && (
            <div className="lg:col-span-6 flex flex-col items-start justify-center lg:pr-10 py-8 text-left">
              <div className="space-y-6 antigravity-float-subtle float-delay-1">
                <div className="flex items-center gap-4">
                  <Logo size="lg" showVersion={false} showSubtitle={false} showText={false} />
                  <span className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-[-0.035em] text-[var(--text)] leading-none">
                    Code<span className="text-[var(--accent)]">Pulse</span>
                  </span>
                </div>

                <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--muted)] leading-snug">
                  Track. <span className="text-[var(--text)]">Compete.</span>{' '}
                  <span className="text-[var(--accent)]">Grow.</span>
                </p>
              </div>
            </div>
          )}

          {/* Right Column / Form Container */}
          <div className={!allowClose ? 'lg:col-span-6 w-full max-w-[440px] mx-auto' : 'w-full'}>
            <div className="glass-panel rounded-3xl p-7 sm:p-9 shadow-[0_24px_60px_rgba(15,23,42,0.12)] relative overflow-hidden antigravity-float-subtle float-delay-2">
              {/* Subtle Decorative Geometric & Wave Patterns inside Card Corners */}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute -top-6 -right-6 w-36 h-36 text-[var(--accent)] opacity-[0.14]"
                viewBox="0 0 120 120"
                fill="none"
              >
                <circle cx="60" cy="60" r="48" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
                <circle cx="60" cy="60" r="32" stroke="currentColor" strokeWidth="1" />
                <path d="M60 8V112M8 60H112" stroke="currentColor" strokeWidth="0.75" />
              </svg>
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-8 -left-8 w-36 h-36 text-[var(--neon-violet)] opacity-[0.12]"
                viewBox="0 0 120 120"
                fill="none"
              >
                <path d="M0 90 Q 30 60 60 90 T 120 90" stroke="currentColor" strokeWidth="1.2" />
                <path d="M0 72 Q 30 42 60 72 T 120 72" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
              </svg>

              {/* Clean Login / Sign Up Switcher */}
              {(view === 'signin' || view === 'signup') && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--glass-pill-bg)] border border-[var(--border)] mb-6">
                  <button
                    type="button"
                    onClick={() => setView('signin')}
                    className={`liquid-btn elastic-pill py-2 rounded-xl text-xs font-semibold transition-all ${
                      view === 'signin'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('signup')}
                    className={`liquid-btn elastic-pill py-2 rounded-xl text-xs font-semibold transition-all ${
                      view === 'signup'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              )}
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
