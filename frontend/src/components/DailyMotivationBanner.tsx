import React, { useState, useEffect, useMemo } from 'react';
import { Quote as QuoteIcon } from 'lucide-react';
import { UserProfile } from '../types';
import { getDailyQuote, Quote } from '../data/quotes';

interface DailyMotivationBannerProps {
  user?: UserProfile | null;
  /** Optional date override for testing or deterministic verification */
  currentDate?: Date;
}

export const DailyMotivationBanner: React.FC<DailyMotivationBannerProps> = ({
  user,
  currentDate
}) => {
  // Deterministic quote calculation based on the local calendar date
  const dateToUse = currentDate || new Date();
  const quote = useMemo(() => getDailyQuote(dateToUse), [dateToUse]);

  // Personalized display name: first name of user or fallback to "Developer"
  const displayName = useMemo(() => {
    if (!user || !user.name || typeof user.name !== 'string') {
      return 'Developer';
    }
    const trimmed = user.name.trim();
    if (!trimmed) return 'Developer';
    // Use first name if multiple words exist
    const parts = trimmed.split(/\s+/);
    return parts[0] || 'Developer';
  }, [user]);

  // Fade animation state
  const [isVisible, setIsVisible] = useState(true);
  const [activeQuote, setActiveQuote] = useState<Quote>(quote);

  useEffect(() => {
    if (activeQuote.id !== quote.id) {
      setIsVisible(false);
      const timer = setTimeout(() => {
        setActiveQuote(quote);
        setIsVisible(true);
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [quote, activeQuote.id]);

  // Render quote text with highlighted words in bright emerald green
  const renderedText = useMemo(() => {
    const text = activeQuote.text;
    const highlight = activeQuote.highlight;

    if (!highlight || !text.includes(highlight)) {
      return `“${text}”`;
    }

    const parts = text.split(highlight);
    return (
      <>
        “{parts[0]}
        <span className="text-[var(--accent)] font-extrabold">{highlight}</span>
        {parts.slice(1).join(highlight)}”
      </>
    );
  }, [activeQuote]);

  return (
    <div
      data-testid="daily-motivation-banner"
      className="glass-panel relative overflow-hidden rounded-2xl border border-[var(--accent)]/25 p-4 sm:p-5 transition-all duration-300 min-h-[96px] flex flex-col justify-center antigravity-float-subtle float-delay-1"
    >
      {/* Background Graphic: Theme-Matched Violet/Cyan Mountain Peak & Climber Illustration */}
      <div
        className="absolute right-0 top-0 bottom-0 w-64 sm:w-80 md:w-96 pointer-events-none select-none overflow-hidden opacity-25 dark:opacity-85"
        style={{
          maskImage: 'linear-gradient(to right, transparent 0%, black 45%)',
          WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 45%)'
        }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 320 120"
          className="w-full h-full object-cover"
          preserveAspectRatio="xMaxYMid meet"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Glowing Violet-Cyan Moon Halo Gradient */}
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.85" />
              <stop offset="35%" stopColor="#8B5CF6" stopOpacity="0.45" />
              <stop offset="65%" stopColor="#6D28D9" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#4C1D95" stopOpacity="0" />
            </radialGradient>

            {/* Atmosphere Sky Gradient */}
            <radialGradient id="skyAura" cx="75%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#7C3AED" stopOpacity="0.24" />
              <stop offset="60%" stopColor="#312E81" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Atmospheric background glow */}
          <rect x="0" y="0" width="320" height="120" fill="url(#skyAura)" />

          {/* Glowing Cyan-Violet Moon with Concentric Halos */}
          <circle cx="236" cy="42" r="38" fill="url(#moonGlow)" />
          <circle cx="236" cy="42" r="16" fill="#C4B5FD" fillOpacity="0.4" />
          <circle cx="236" cy="42" r="10" fill="#E0F2FE" fillOpacity="0.85" />

          {/* Star specks */}
          <circle cx="160" cy="22" r="1" fill="#A78BFA" fillOpacity="0.7" />
          <circle cx="195" cy="15" r="1.2" fill="#00F0FF" fillOpacity="0.8" />
          <circle cx="280" cy="25" r="1" fill="#C4B5FD" fillOpacity="0.75" />
          <circle cx="295" cy="50" r="0.8" fill="#00F0FF" fillOpacity="0.6" />
          <circle cx="140" cy="40" r="0.8" fill="#A78BFA" fillOpacity="0.45" />

          {/* Distant Mountain Silhouettes (Deep indigo-violet) */}
          <path
            d="M100 120 L150 78 L180 92 L220 62 L260 88 L300 68 L320 80 L320 120 Z"
            fill="#312E81"
            fillOpacity="0.55"
          />

          {/* Middle Mountain Ridge */}
          <path
            d="M130 120 L175 80 L205 95 L235 55 L270 82 L320 50 L320 120 Z"
            fill="#1E1B4B"
            fillOpacity="0.78"
          />

          {/* Foreground Mountain Summit with Peak */}
          <path
            d="M150 120 L212 48 L250 85 L285 60 L320 90 L320 120 Z"
            fill="#13102E"
            fillOpacity="0.92"
          />

          {/* Climber on the Summit Peak (Holding Flag) */}
          {/* Flag Pole & Flag */}
          <line x1="218" y1="48" x2="218" y2="24" stroke="#A78BFA" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M218 24 L232 29 L218 35 Z" fill="#00F0FF" />

          {/* Climber Silhouette */}
          {/* Head */}
          <circle cx="212" cy="38" r="2.2" fill="#0B091D" />
          {/* Torso & Backpack */}
          <path d="M210 40 L214 40 L213 45 L209 45 Z" fill="#0B091D" />
          {/* Raised Arm to Flagpole */}
          <line x1="213" y1="41" x2="218" y2="36" stroke="#0B091D" strokeWidth="1.2" strokeLinecap="round" />
          {/* Left Leg */}
          <line x1="210" y1="45" x2="208" y2="50" stroke="#0B091D" strokeWidth="1.4" strokeLinecap="round" />
          {/* Right Leg on Peak */}
          <line x1="212" y1="45" x2="214" y2="49" stroke="#0B091D" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </div>

      {/* Main Banner Content */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left Side: Quote Badge, Text, and Author */}
        <div className="flex items-start gap-3 sm:gap-3.5 max-w-2xl">
          {/* Quotation Marks Badge */}
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent)]/35 text-[var(--accent)] flex items-center justify-center shrink-0 shadow-inner mt-0.5">
            <QuoteIcon className="w-5 h-5 fill-current opacity-85" />
          </div>

          {/* Quote & Author with Subtle Fade Animation */}
          <div
            className={`transition-opacity duration-300 motion-reduce:transition-none ${
              isVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <p className="text-sm sm:text-base md:text-[17px] font-bold text-[var(--text)] tracking-tight leading-snug font-sans">
              {renderedText}
            </p>
            <p className="text-xs text-[var(--accent)] font-mono font-medium mt-1">
              — {activeQuote.author}
            </p>
          </div>
        </div>

        {/* Right Side: Personalized Greeting & Encouragement */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 lg:pl-6 lg:border-l lg:border-[var(--border)] py-0.5 self-start lg:self-center">
          {/* Trophy Icon */}
          <div className="text-xl sm:text-2xl select-none" role="img" aria-label="Trophy">
            🏆
          </div>

          {/* Encouragement Greeting */}
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--text)] tracking-tight font-sans">
              Keep coding, {displayName}!
            </h3>
            <p className="text-xs text-[var(--muted)] font-medium mt-0.5 flex items-center gap-1">
              <span>You&apos;re doing great!</span>
              <span className="text-[var(--accent)]">✨</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
