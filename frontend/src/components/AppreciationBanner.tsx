import React, { useEffect, useState } from 'react';
import { Sparkles, Flame, X, Award } from 'lucide-react';

export interface AppreciationPayload {
  id: number;
  title: string;
  message: string;
  streakDays: number;
  milestone?: number | null;
}

interface AppreciationBannerProps {
  celebration: AppreciationPayload | null;
  onDismiss: () => void;
}

export const AppreciationBanner: React.FC<AppreciationBannerProps> = ({
  celebration,
  onDismiss
}) => {
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!celebration) return;
    setClosing(false);

    const autoCloseTimer = setTimeout(() => {
      setClosing(true);
    }, 6500);

    const removeTimer = setTimeout(() => {
      onDismiss();
    }, 7000);

    return () => {
      clearTimeout(autoCloseTimer);
      clearTimeout(removeTimer);
    };
  }, [celebration, onDismiss]);

  if (!celebration) return null;

  const handleClose = () => {
    setClosing(true);
    setTimeout(onDismiss, 320);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="appreciation-celebration"
      className={`fixed top-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] transition-all duration-500 ease-out ${
        closing
          ? 'opacity-0 translate-y-[-10px] scale-95 pointer-events-none'
          : 'opacity-100 translate-y-0 scale-100 animate-liquid-reveal'
      }`}
    >
      <div className="glass-modal relative overflow-hidden rounded-2xl p-4 border border-[var(--accent)]/40 shadow-[0_18px_50px_rgba(0,240,255,0.22)]">
        {/* Ambient Celebration Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl animate-celebration-pulse"
          style={{
            background: 'radial-gradient(circle, rgba(0, 240, 255, 0.36), rgba(124, 58, 237, 0.22), transparent 70%)'
          }}
        />

        {/* Floating Sparkle SVG Ribbons */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute right-8 top-2 w-16 h-16 opacity-80 animate-sparkle-drift"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M18 14L20 20L26 22L20 24L18 30L16 24L10 22L16 20L18 14Z" fill="#00F0FF" fillOpacity="0.85" />
          <path d="M46 24L47.5 28.5L52 30L47.5 31.5L46 36L44.5 31.5L40 30L44.5 28.5L46 24Z" fill="#A855F7" fillOpacity="0.9" />
          <circle cx="34" cy="14" r="2.2" fill="#FBBF24" fillOpacity="0.9" />
          <circle cx="52" cy="48" r="1.8" fill="#00F0FF" fillOpacity="0.75" />
        </svg>

        <div className="relative z-10 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00F0FF]/25 to-[#7C3AED]/30 border border-[var(--accent)]/40 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(0,240,255,0.25)]">
            {celebration.milestone ? (
              <Award className="w-5 h-5 text-[var(--warm)]" />
            ) : (
              <Flame className="w-5 h-5 text-[var(--accent)]" />
            )}
          </div>

          <div className="flex-1 min-w-0 pr-5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent)]/30 inline-flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" />
                <span>{celebration.streakDays}d Streak</span>
              </span>
              {celebration.milestone && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--warm-muted)] text-[var(--warm)] border border-[var(--warm)]/30">
                  Milestone
                </span>
              )}
            </div>

            <h4 className="text-sm font-bold text-[var(--text)] mt-1.5 leading-snug">
              {celebration.title}
            </h4>
            <p className="text-xs text-[var(--muted)] mt-0.5 leading-relaxed">
              {celebration.message}
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Dismiss celebration"
            className="absolute top-0 right-0 p-1 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
