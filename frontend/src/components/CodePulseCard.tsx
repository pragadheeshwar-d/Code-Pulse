import React, { useState } from 'react';
import { Copy, Check, Download, Share2, Flame, Calendar, Code2, Sparkles } from 'lucide-react';
import { PlatformCardData, UserProfile } from '../types';
import { PlatformIcon } from './PlatformIcon';
import { AntigravityCard } from './AntigravityCard';
import { useToast } from './Toast';

interface CodePulseCardProps {
  user: UserProfile | null;
  handle: string;
  profileUrl: string;
  totalSolved: number;
  activeDays: number;
  loginStreak: number;
  bestStreak: number;
  platforms: PlatformCardData[];
}

export const CodePulseCard: React.FC<CodePulseCardProps> = ({
  user,
  handle,
  profileUrl,
  totalSolved,
  activeDays,
  loginStreak,
  bestStreak,
  platforms
}) => {
  const { success, info } = useToast();
  const [copied, setCopied] = useState(false);

  const displayName = user?.name || 'CodePulse Developer';
  const connectedPlatforms = platforms.filter(p => p.connected);
  const displayPlatforms = connectedPlatforms.length > 0 ? connectedPlatforms : platforms.slice(0, 4);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      success('Profile link copied', profileUrl);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      info('Profile URL', profileUrl);
    }
  };

  const handleDownloadSvg = () => {
    const safeName = displayName.replace(/[<>&"']/g, '');
    const safeHandle = handle.replace(/[<>&"']/g, '');
    const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="380" viewBox="0 0 720 380">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1E1B4B"/>
      <stop offset="55%" stop-color="#312E81"/>
      <stop offset="100%" stop-color="#4C1D95"/>
    </linearGradient>
    <linearGradient id="pill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#6366F1"/>
      <stop offset="100%" stop-color="#A855F7"/>
    </linearGradient>
  </defs>
  <rect width="720" height="380" rx="28" fill="url(#bg)"/>
  <rect x="16" y="16" width="688" height="348" rx="22" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
  <circle cx="84" cy="86" r="32" fill="url(#pill)"/>
  <text x="84" y="95" text-anchor="middle" fill="#FFFFFF" font-family="Inter,system-ui,sans-serif" font-size="24" font-weight="800">${safeName.charAt(0).toUpperCase()}</text>
  <text x="134" y="80" fill="#FFFFFF" font-family="Inter,system-ui,sans-serif" font-size="24" font-weight="800">${safeName}</text>
  <text x="134" y="106" fill="#C4B5FD" font-family="monospace" font-size="14">@${safeHandle}</text>
  <text x="640" y="84" text-anchor="end" fill="#A5B4FC" font-family="Inter,system-ui,sans-serif" font-size="14" font-weight="700">CodePulse Card</text>
  <rect x="44" y="150" width="196" height="98" rx="16" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.14)"/>
  <text x="64" y="182" fill="#CBD5E1" font-family="monospace" font-size="12">PROBLEMS SOLVED</text>
  <text x="64" y="224" fill="#FFFFFF" font-family="monospace" font-size="32" font-weight="800">${totalSolved}</text>
  <rect x="262" y="150" width="196" height="98" rx="16" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.14)"/>
  <text x="282" y="182" fill="#CBD5E1" font-family="monospace" font-size="12">ACTIVE DAYS</text>
  <text x="282" y="224" fill="#FFFFFF" font-family="monospace" font-size="32" font-weight="800">${activeDays}</text>
  <rect x="480" y="150" width="196" height="98" rx="16" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.14)"/>
  <text x="500" y="182" fill="#CBD5E1" font-family="monospace" font-size="12">LOGIN STREAK</text>
  <text x="500" y="224" fill="#FBBF24" font-family="monospace" font-size="32" font-weight="800">${loginStreak}d</text>
  <text x="48" y="318" fill="#CBD5E1" font-family="monospace" font-size="13">${profileUrl}</text>
</svg>`;

    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codepulse-card-${safeHandle}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    success('CodePulse Card exported', `Saved codepulse-card-${safeHandle}.svg`);
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${displayName} — CodePulse Card`,
          text: `Check out my coding progress on CodePulse (${totalSolved} solved, ${loginStreak}d streak)`,
          url: profileUrl
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    handleCopyLink();
  };

  return (
    <AntigravityCard
      floatIndex={3}
      glowTone="violet"
      className="p-6 sm:p-7"
      data-testid="codepulse-card"
    >
      <div className="space-y-6">
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-black text-xl font-mono shadow-lg shrink-0">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-[var(--text)] tracking-tight truncate">
                  {displayName}
                </h3>
                <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-mono text-[var(--accent)] inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>CodePulse Card</span>
                </span>
              </div>
              <p className="text-xs font-mono text-[var(--muted)] mt-0.5 truncate">
                @{handle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopyLink}
              className="liquid-btn elastic-pill glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--neon-emerald)]" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="liquid-btn elastic-pill glass-pill px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[var(--neon-violet)]" />
              <span>Export SVG</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="liquid-btn elastic-pill px-3.5 py-1.5 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {/* Key Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="glass-pill rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Solved</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
              {totalSolved}
            </div>
          </div>
          <div className="glass-pill rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Calendar className="w-3.5 h-3.5 text-[var(--neon-violet)]" />
              <span>Active Days</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
              {activeDays}
            </div>
          </div>
          <div className="glass-pill rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Flame className="w-3.5 h-3.5 text-[var(--warm)]" />
              <span>Login Streak</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--warm)] mt-1 tabular-nums">
              {loginStreak}d
            </div>
          </div>
          <div className="glass-pill rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--muted)] uppercase">
              <Sparkles className="w-3.5 h-3.5 text-[var(--neon-emerald)]" />
              <span>Best Streak</span>
            </div>
            <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
              {bestStreak}d
            </div>
          </div>
        </div>

        {/* Connected Platform Logos & Highlights */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-[var(--border)]">
          <div className="flex items-center gap-3 flex-wrap">
            {displayPlatforms.map(p => (
              <div
                key={p.platform}
                className="glass-pill px-3.5 py-2 rounded-full inline-flex items-center gap-2.5 text-xs text-[var(--text)] border border-sky-400/15"
              >
                <PlatformIcon platform={p.platform} className="w-4 h-4 shrink-0" />
                <span className="font-semibold capitalize">{p.platform}</span>
                {p.connected && p.username && (
                  <span className="font-mono text-[11px] text-[var(--muted)]">@{p.username}</span>
                )}
              </div>
            ))}
          </div>

          <span className="text-[11px] font-mono text-[var(--muted)] truncate">
            {profileUrl}
          </span>
        </div>
      </div>
    </AntigravityCard>
  );
};
