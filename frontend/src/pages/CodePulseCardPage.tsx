import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Copy,
  Check,
  ExternalLink,
  Share2,
  Flame,
  Calendar,
  Code2,
  Sparkles,
  Linkedin,
  Pause,
  Play,
  GitBranch
} from 'lucide-react';
import { UserProfile, PlatformCardData, DashboardOverview } from '../types';
import { LoginStreakState } from '../utils/loginStreak';
import { deriveUsernameHandle } from './ProfilePage';
import { PlatformIcon } from '../components/PlatformIcon';
import { AntigravityCard } from '../components/AntigravityCard';
import { useToast } from '../components/Toast';
import { getStoredAvatar, subscribeAvatarChange } from '../utils/avatarStorage';

interface CodePulseCardPageProps {
  user: UserProfile | null;
  platforms: PlatformCardData[];
  overview: DashboardOverview | null;
  loginStreak: LoginStreakState;
  onBackToProfile: () => void;
}

type CardMode = 'code' | 'development';

export const CodePulseCardPage: React.FC<CodePulseCardPageProps> = ({
  user,
  platforms,
  overview,
  loginStreak,
  onBackToProfile
}) => {
  const { success, info } = useToast();
  const [mode, setMode] = useState<CardMode>('code');
  const [autoRotate, setAutoRotate] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const userKey = user?.email || user?.id;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => getStoredAvatar(userKey));

  useEffect(() => {
    setAvatarUrl(getStoredAvatar(userKey));
    return subscribeAvatarChange(() => setAvatarUrl(getStoredAvatar(userKey)));
  }, [userKey]);

  // Auto-rotate smoothly between Code and Development modes
  useEffect(() => {
    if (!autoRotate || isHovered) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      setMode(prev => (prev === 'code' ? 'development' : 'code'));
    }, 4500);
    return () => window.clearInterval(timer);
  }, [autoRotate, isHovered]);

  const handle = deriveUsernameHandle(user);
  const displayName = user?.name || 'CodePulse Developer';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://codepulse.dev';
  const profileUrl = `${origin}/@${handle}`;

  const totalSolved =
    overview?.total_problems ?? platforms.reduce((sum, p) => sum + (p.stats?.total_solved || 0), 0);
  const activeDays =
    overview?.active_days ?? Math.max(0, ...platforms.map(p => p.stats?.active_days || 0));
  const totalSubmissions =
    overview?.total_submissions ?? platforms.reduce((sum, p) => sum + (p.stats?.total_submissions || 0), 0);
  const connectedPlatforms = platforms.filter(p => p.connected);
  const displayPlatforms = connectedPlatforms.length > 0 ? connectedPlatforms : platforms.slice(0, 4);

  const tags =
    mode === 'code'
      ? ['#DSA', '#CP', '#ALGORITHMS', '#STREAK']
      : ['#DEVELOPMENT', '#GITHUB', '#FULLSTACK', '#OPENSOURCE'];

  const linkedInCaption = `Tracking my coding consistency with #CodePulseCard! ${totalSolved} problems solved, ${activeDays} active days, and a ${loginStreak.currentStreak}-day streak. View my profile: ${profileUrl}`;

  const buildCardSvg = () => {
    const safeName = displayName.replace(/[<>&"']/g, '');
    const safeHandle = handle.replace(/[<>&"']/g, '');
    const metric1Label = mode === 'code' ? 'SOLVED' : 'SUBMISSIONS';
    const metric1Val = mode === 'code' ? totalSolved : totalSubmissions;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="440" height="580" viewBox="0 0 440 580">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#18181B"/>
      <stop offset="55%" stop-color="#27272A"/>
      <stop offset="100%" stop-color="#09090B"/>
    </linearGradient>
    <linearGradient id="avatarGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#6366F1"/>
    </linearGradient>
  </defs>
  <rect width="440" height="580" rx="32" fill="url(#cardBg)"/>
  <rect x="16" y="16" width="408" height="548" rx="26" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
  <circle cx="220" cy="108" r="44" fill="url(#avatarGrad)"/>
  <text x="220" y="121" text-anchor="middle" fill="#FFFFFF" font-family="Inter,system-ui,sans-serif" font-size="34" font-weight="800">${safeName.charAt(0).toUpperCase()}</text>
  <text x="220" y="182" text-anchor="middle" fill="#FFFFFF" font-family="Inter,system-ui,sans-serif" font-size="24" font-weight="800">${safeName}</text>
  <text x="220" y="208" text-anchor="middle" fill="#A1A1AA" font-family="monospace" font-size="14">@${safeHandle}</text>
  <rect x="36" y="242" width="174" height="92" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)"/>
  <text x="54" y="274" fill="#A1A1AA" font-family="monospace" font-size="11">${metric1Label}</text>
  <text x="54" y="314" fill="#FFFFFF" font-family="monospace" font-size="30" font-weight="800">${metric1Val}</text>
  <rect x="230" y="242" width="174" height="92" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)"/>
  <text x="248" y="274" fill="#A1A1AA" font-family="monospace" font-size="11">ACTIVE DAYS</text>
  <text x="248" y="314" fill="#FFFFFF" font-family="monospace" font-size="30" font-weight="800">${activeDays}</text>
  <rect x="36" y="352" width="368" height="82" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)"/>
  <text x="54" y="384" fill="#A1A1AA" font-family="monospace" font-size="11">STREAK</text>
  <text x="54" y="416" fill="#F59E0B" font-family="monospace" font-size="26" font-weight="800">${loginStreak.currentStreak}d (Best: ${loginStreak.bestStreak}d)</text>
  <text x="220" y="486" text-anchor="middle" fill="#E4E4E7" font-family="monospace" font-size="12">${tags.join('  ')}</text>
  <text x="220" y="534" text-anchor="middle" fill="#10B981" font-family="monospace" font-size="12">#CodePulseCard · /@${safeHandle}</text>
</svg>`;
  };

  const handleDownloadSvg = () => {
    const svg = buildCardSvg();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codepulse-card-${handle}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    success('Card downloaded', `codepulse-card-${handle}.svg`);
  };

  const handleDownloadPng = () => {
    const svg = buildCardSvg();
    const img = new Image();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 880;
      canvas.height = 1160;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 880, 1160);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement('a');
            a.href = pngUrl;
            a.download = `codepulse-card-${handle}.png`;
            a.click();
            URL.revokeObjectURL(pngUrl);
            success('PNG downloaded', `codepulse-card-${handle}.png`);
          }
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopiedLink(true);
      success('Card link copied', profileUrl);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      info('Profile link', profileUrl);
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(linkedInCaption);
      setCopiedCaption(true);
      success('Caption copied', 'Ready to paste on LinkedIn');
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleShareLinkedIn = () => {
    const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(profileUrl)}`;
    window.open(linkedInUrl, '_blank', 'noopener,noreferrer');
  };

  const handleExternalShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${displayName} — #CodePulseCard`,
          text: linkedInCaption,
          url: profileUrl
        });
        return;
      } catch {
        // Fallback
      }
    }
    handleCopyLink();
  };

  return (
    <div className="space-y-6 animate-liquid-reveal" data-testid="codepulse-card-page">
      {/* Top Bar: Back + 2-Mode Switcher (Code / Development) + Auto-Rotate Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToProfile}
          className="liquid-btn glass-pill self-start px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text)] inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Back to Profile</span>
        </button>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--glass-pill-bg)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setMode('code');
                setAutoRotate(false);
              }}
              data-testid="card-mode-code"
              className={`liquid-btn elastic-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                mode === 'code'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('development');
                setAutoRotate(false);
              }}
              data-testid="card-mode-development"
              className={`liquid-btn elastic-pill px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                mode === 'development'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Development</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAutoRotate(prev => !prev)}
            title={autoRotate ? 'Pause auto-rotate' : 'Resume auto-rotate'}
            aria-label={autoRotate ? 'Pause auto-rotate' : 'Resume auto-rotate'}
            className="liquid-btn glass-pill p-2 rounded-xl text-[var(--muted)] hover:text-[var(--text)]"
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Split Stage: Auto-Rotating Portrait Card Preview + Share Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Portrait CodePulse Card Preview */}
        <div
          className="lg:col-span-6 flex justify-center"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <AntigravityCard
            floatIndex={2}
            glowTone="emerald"
            className="w-full max-w-[380px] p-7 rounded-3xl transition-all duration-500"
            data-testid="portrait-codepulse-card"
          >
            <div key={mode} className="flex flex-col items-center text-center space-y-5 animate-liquid-reveal">
              {/* Mode Badge */}
              <div className="w-full flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--muted)]">
                <span className="glass-pill px-2.5 py-0.5 rounded-full text-[var(--accent)] font-semibold">
                  {mode === 'code' ? 'Code Mode' : 'Development Mode'}
                </span>
                <span>{autoRotate && !isHovered ? 'Auto-rotating' : 'Paused'}</span>
              </div>

              {/* Avatar & Identity */}
              <div className="w-20 h-20 rounded-3xl overflow-hidden bg-gradient-to-br from-[var(--accent)] to-[var(--neon-violet)] text-white flex items-center justify-center font-black text-3xl font-mono shadow-xl">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Profile avatar" className="w-full h-full object-cover" />
                ) : (
                  displayName.charAt(0).toUpperCase()
                )}
              </div>
              <div>
                <h2 className="text-xl font-bold text-[var(--text)] tracking-tight">
                  {displayName}
                </h2>
                <p className="text-xs font-mono text-[var(--accent)] mt-0.5">@{handle}</p>
              </div>

              {/* Mode-Specific Stats Highlights */}
              {mode === 'code' ? (
                <div className="grid grid-cols-2 gap-3 w-full">
                  <div className="glass-pill rounded-2xl p-3.5 text-left">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)] uppercase">
                      <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Solved</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
                      {totalSolved}
                    </div>
                  </div>
                  <div className="glass-pill rounded-2xl p-3.5 text-left">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)] uppercase">
                      <Calendar className="w-3.5 h-3.5 text-[var(--neon-violet)]" />
                      <span>Active Days</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
                      {activeDays}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 w-full">
                  <div className="glass-pill rounded-2xl p-3.5 text-left">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)] uppercase">
                      <GitBranch className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Submissions</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
                      {totalSubmissions}
                    </div>
                  </div>
                  <div className="glass-pill rounded-2xl p-3.5 text-left">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)] uppercase">
                      <Calendar className="w-3.5 h-3.5 text-[var(--neon-violet)]" />
                      <span>Platforms</span>
                    </div>
                    <div className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
                      {connectedPlatforms.length}
                    </div>
                  </div>
                </div>
              )}

              <div className="glass-pill rounded-2xl p-3.5 w-full flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                  <Flame className="w-4 h-4 text-[var(--warm)]" />
                  <span>Streak</span>
                </div>
                <span className="font-mono font-bold text-sm text-[var(--warm)] tabular-nums">
                  {loginStreak.currentStreak}d (Best {loginStreak.bestStreak}d)
                </span>
              </div>

              {/* Connected Platform Logos */}
              <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                {mode === 'development' && (
                  <div className="glass-pill w-9 h-9 rounded-xl flex items-center justify-center" title="GitHub">
                    <PlatformIcon platform="github" className="w-4 h-4" />
                  </div>
                )}
                {displayPlatforms.map(p => (
                  <div
                    key={p.platform}
                    className="glass-pill w-9 h-9 rounded-xl flex items-center justify-center"
                    title={p.platform}
                  >
                    <PlatformIcon platform={p.platform} className="w-4 h-4" />
                  </div>
                ))}
              </div>

              {/* Skill / Tag Pills */}
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                {tags.map(tag => (
                  <span
                    key={tag}
                    className="glass-pill px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold text-[var(--accent)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="pt-2 border-t border-[var(--border)] w-full flex items-center justify-between text-[10px] font-mono text-[var(--muted)]">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                  <span>#CodePulseCard</span>
                </span>
                <span>/@{handle}</span>
              </div>
            </div>
          </AntigravityCard>
        </div>

        {/* Right: Share & Export Panel */}
        <div className="lg:col-span-6">
          <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="space-y-1.5">
              <h3 className="text-xl font-bold text-[var(--text)] tracking-tight">
                Share your <span className="text-[var(--accent)]">#CodePulseCard</span> with friends and recruiters
              </h3>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Export your liquid-glass developer card or share your unique profile link directly.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadPng}
                data-testid="download-card-png"
                className="liquid-btn glass-pill py-3 px-4 rounded-xl text-xs font-semibold text-[var(--text)] flex items-center justify-center gap-2 hover:border-[var(--accent)]/50"
              >
                <Download className="w-4 h-4 text-[var(--accent)]" />
                <span>Download PNG</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                data-testid="download-card-svg"
                className="liquid-btn glass-pill py-3 px-4 rounded-xl text-xs font-semibold text-[var(--text)] flex items-center justify-center gap-2 hover:border-[var(--neon-violet)]/50"
              >
                <Download className="w-4 h-4 text-[var(--neon-violet)]" />
                <span>Download SVG</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                data-testid="card-copy-link"
                className="liquid-btn glass-pill py-3 px-4 rounded-xl text-xs font-semibold text-[var(--text)] flex items-center justify-center gap-2 hover:border-[var(--accent)]/50"
              >
                {copiedLink ? <Check className="w-4 h-4 text-[var(--neon-emerald)]" /> : <Copy className="w-4 h-4 text-[var(--accent)]" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>

              <button
                type="button"
                onClick={handleExternalShare}
                className="liquid-btn glass-pill py-3 px-4 rounded-xl text-xs font-semibold text-[var(--text)] flex items-center justify-center gap-2 hover:border-[var(--accent)]/50"
              >
                <ExternalLink className="w-4 h-4 text-[var(--accent)]" />
                <span>External Share</span>
              </button>
            </div>

            {/* Share on LinkedIn CTA */}
            <button
              type="button"
              onClick={handleShareLinkedIn}
              data-testid="share-linkedin-btn"
              className="liquid-btn border-chase w-full py-3 px-4 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-bold shadow-md flex items-center justify-center gap-2 transition-colors"
            >
              <Linkedin className="w-4 h-4" />
              <span>Share on LinkedIn!</span>
              <Share2 className="w-3.5 h-3.5 opacity-85" />
            </button>

            {/* Copy Caption Helper */}
            <div className="glass-pill rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)]">
                  LinkedIn Caption
                </span>
                <button
                  type="button"
                  onClick={handleCopyCaption}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                >
                  {copiedCaption ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCaption ? 'Copied' : 'Copy Caption'}</span>
                </button>
              </div>
              <p className="text-xs text-[var(--text)]/90 leading-relaxed">
                {linkedInCaption}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
