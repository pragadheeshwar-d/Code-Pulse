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
        <span className="text-emerald-400 font-extrabold">{highlight}</span>
        {parts.slice(1).join(highlight)}”
      </>
    );
  }, [activeQuote]);

  return (
    <div
      data-testid="daily-motivation-banner"
      className="glass-panel relative overflow-hidden rounded-2xl border border-[#00F0FF]/25 bg-gradient-to-r from-[#091228]/70 via-[#101232]/65 to-[#0b192c]/65 p-4 sm:p-5 shadow-[0_0_32px_rgba(0,240,255,0.12)] transition-all duration-300 min-h-[96px] flex flex-col justify-center antigravity-float-subtle float-delay-1"
    >
      {/* Background Graphic: Atmospheric Mountain Peak & Climber Illustration */}
      <div
        className="absolute right-0 top-0 bottom-0 w-64 sm:w-80 md:w-96 pointer-events-none select-none overflow-hidden opacity-90 sm:opacity-100"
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
            {/* Smooth horizontal gradient to blend seamlessly into banner background */}
            <linearGradient id="fadeIntoBanner" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0b1a13" stopOpacity="1" />
              <stop offset="35%" stopColor="#0b1a13" stopOpacity="0.8" />
              <stop offset="70%" stopColor="#0b1a13" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0b1a13" stopOpacity="0" />
            </linearGradient>

            {/* Glowing Moon Halo Gradient */}
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.85" />
              <stop offset="30%" stopColor="#10b981" stopOpacity="0.45" />
              <stop offset="60%" stopColor="#059669" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#047857" stopOpacity="0" />
            </radialGradient>

            {/* Atmosphere Sky Gradient */}
            <radialGradient id="skyAura" cx="75%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
              <stop offset="60%" stopColor="#064e3b" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Atmospheric background glow */}
          <rect x="0" y="0" width="320" height="120" fill="url(#skyAura)" />

          {/* Glowing Green Moon with Concentric Halos */}
          <circle cx="236" cy="42" r="38" fill="url(#moonGlow)" />
          <circle cx="236" cy="42" r="16" fill="#a7f3d0" fillOpacity="0.4" />
          <circle cx="236" cy="42" r="10" fill="#ecfdf5" fillOpacity="0.85" />

          {/* Star specks */}
          <circle cx="160" cy="22" r="1" fill="#6ee7b7" fillOpacity="0.6" />
          <circle cx="195" cy="15" r="1.2" fill="#6ee7b7" fillOpacity="0.8" />
          <circle cx="280" cy="25" r="1" fill="#6ee7b7" fillOpacity="0.7" />
          <circle cx="295" cy="50" r="0.8" fill="#6ee7b7" fillOpacity="0.5" />
          <circle cx="140" cy="40" r="0.8" fill="#6ee7b7" fillOpacity="0.4" />

          {/* Distant Mountain Silhouettes (Deep teal-emerald) */}
          <path
            d="M100 120 L150 78 L180 92 L220 62 L260 88 L300 68 L320 80 L320 120 Z"
            fill="#09261a"
            fillOpacity="0.75"
          />

          {/* Middle Mountain Ridge */}
          <path
            d="M130 120 L175 80 L205 95 L235 55 L270 82 L320 50 L320 120 Z"
            fill="#061f14"
            fillOpacity="0.9"
          />

          {/* Foreground Mountain Summit with Peak */}
          <path
            d="M150 120 L212 48 L250 85 L285 60 L320 90 L320 120 Z"
            fill="#03130c"
          />

          {/* Climber on the Summit Peak (Holding Flag) */}
          {/* Flag Pole & Flag */}
          <line x1="218" y1="48" x2="218" y2="24" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M218 24 L232 29 L218 35 Z" fill="#10b981" />

          {/* Climber Silhouette */}
          {/* Head */}
          <circle cx="212" cy="38" r="2.2" fill="#020805" />
          {/* Torso & Backpack */}
          <path d="M210 40 L214 40 L213 45 L209 45 Z" fill="#020805" />
          {/* Raised Arm to Flagpole */}
          <line x1="213" y1="41" x2="218" y2="36" stroke="#020805" strokeWidth="1.2" strokeLinecap="round" />
          {/* Left Leg */}
          <line x1="210" y1="45" x2="208" y2="50" stroke="#020805" strokeWidth="1.4" strokeLinecap="round" />
          {/* Right Leg on Peak */}
          <line x1="212" y1="45" x2="214" y2="49" stroke="#020805" strokeWidth="1.4" strokeLinecap="round" />

          {/* Left-edge smooth fade overlay */}
          <rect x="0" y="0" width="160" height="120" fill="url(#fadeIntoBanner)" />
        </svg>
      </div>

      {/* Main Banner Content */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left Side: Quote Badge, Text, and Author */}
        <div className="flex items-start gap-3 sm:gap-3.5 max-w-2xl">
          {/* Quotation Marks Badge */}
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-950/80 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0 shadow-inner mt-0.5">
            <QuoteIcon className="w-5 h-5 fill-emerald-400/20 text-emerald-400" />
          </div>

          {/* Quote & Author with Subtle Fade Animation */}
          <div
            className={`transition-opacity duration-300 motion-reduce:transition-none ${
              isVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <p className="text-sm sm:text-base md:text-[17px] font-bold text-white tracking-tight leading-snug font-sans">
              {renderedText}
            </p>
            <p className="text-xs text-emerald-400/75 font-mono font-medium mt-1">
              — {activeQuote.author}
            </p>
          </div>
        </div>

        {/* Right Side: Personalized Greeting & Encouragement */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 lg:pl-6 lg:border-l lg:border-emerald-500/20 py-0.5 self-start lg:self-center">
          {/* Trophy Icon */}
          <div className="text-xl sm:text-2xl select-none" role="img" aria-label="Trophy">
            🏆
          </div>

          {/* Encouragement Greeting */}
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white tracking-tight font-sans">
              Keep coding, {displayName}!
            </h3>
            <p className="text-xs text-[var(--muted)] font-medium mt-0.5 flex items-center gap-1">
              <span>You&apos;re doing great!</span>
              <span className="text-emerald-400">💚</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
