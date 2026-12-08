import React, { useEffect, useState } from 'react';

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
    }, 2000);

    const removeTimer = setTimeout(() => {
      onDismiss();
    }, 2500);

    return () => {
      clearTimeout(autoCloseTimer);
      clearTimeout(removeTimer);
    };
  }, [celebration, onDismiss]);

  if (!celebration) return null;

  const handleSkip = () => {
    setClosing(true);
    setTimeout(onDismiss, 350);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="appreciation-celebration"
      onClick={handleSkip}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070815] transition-all duration-500 ease-out cursor-pointer select-none ${
        closing ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Full-page ambient fire + violet aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 46%, rgba(251,146,60,0.22), rgba(124,58,237,0.16) 35%, rgba(7,8,21,0.95) 72%)'
        }}
      />

      <div className="relative z-10 flex flex-col items-center justify-center">
        {/* Intense Center Glow */}
        <div
          aria-hidden="true"
          className="absolute w-64 h-64 rounded-full blur-3xl animate-celebration-pulse"
          style={{
            background:
              'radial-gradient(circle, rgba(251,146,60,0.55), rgba(245,158,11,0.25), transparent 70%)'
          }}
        />

        {/* Rising Spark Embers */}
        <span
          aria-hidden="true"
          className="absolute -left-10 bottom-16 text-2xl animate-ember-rise"
        >
          ✨
        </span>
        <span
          aria-hidden="true"
          className="absolute -right-10 bottom-14 text-xl animate-ember-rise"
          style={{ animationDelay: '0.3s' }}
        >
          ✨
        </span>
        <span
          aria-hidden="true"
          className="absolute left-4 bottom-24 text-lg animate-ember-rise"
          style={{ animationDelay: '0.6s' }}
        >
          🔥
        </span>

        {/* Big Igniting Emoji */}
        <div className="relative animate-fire-ignite">
          <span
            className="block text-[96px] sm:text-[120px] leading-none animate-flame-flicker drop-shadow-[0_0_40px_rgba(251,146,60,0.9)]"
            role="img"
            aria-label="Fire streak"
          >
            {celebration.milestone ? '🏆' : '🔥'}
          </span>
        </div>

        {/* Streak Counter */}
        <div className="relative mt-6 text-center space-y-1.5">
          <div className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-white">
            {celebration.streakDays}-Day Streak!
          </div>
          <div className="text-xs font-mono uppercase tracking-widest text-amber-300/80">
            CodePulse Daily Spark
          </div>
        </div>
      </div>
    </div>
  );
};
