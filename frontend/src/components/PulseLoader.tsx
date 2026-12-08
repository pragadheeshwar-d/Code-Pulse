import React from 'react';
import { Logo } from './Logo';

/**
 * Animated ECG / pulse-rate waveform loader paired with CodePulse branding.
 */
export const PulseLoader: React.FC = () => {
  return (
    <div
      className="min-h-screen min-h-[100dvh] w-full bg-[var(--bg)] flex flex-col items-center justify-center p-6 relative overflow-hidden"
      aria-label="Loading CodePulse"
      role="status"
      data-testid="pulse-loader"
    >
      <div className="glass-panel rounded-3xl px-8 py-7 flex flex-col items-center gap-5 max-w-xs w-full shadow-[var(--glass-shadow)] animate-liquid-reveal">
        <div className="flex items-center gap-3">
          <Logo size="md" showVersion={false} showSubtitle={false} showText={false} />
          <span className="text-2xl font-extrabold tracking-tight text-[var(--text)]">
            Code<span className="text-[var(--accent)]">Pulse</span>
          </span>
        </div>

        {/* Moving ECG / Pulse-Rate Waveform */}
        <div className="w-full h-14 relative flex items-center justify-center overflow-hidden">
          <svg
            viewBox="0 0 240 56"
            className="w-full h-full overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="pulseLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.15" />
                <stop offset="50%" stopColor="var(--accent)" stopOpacity="1" />
                <stop offset="100%" stopColor="var(--neon-violet)" stopOpacity="0.9" />
              </linearGradient>
            </defs>

            {/* Faint baseline trace */}
            <path
              d="M0 28 H54 L66 28 L76 16 L88 42 L100 8 L112 48 L122 20 L132 28 H240"
              stroke="var(--border)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Animated traveling pulse-rate trace */}
            <path
              d="M0 28 H54 L66 28 L76 16 L88 42 L100 8 L112 48 L122 20 L132 28 H240"
              stroke="url(#pulseLineGrad)"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="120 260"
              style={{ animation: 'pulseTrace 1.65s linear infinite' }}
            />
          </svg>
        </div>
      </div>
    </div>
  );
};
