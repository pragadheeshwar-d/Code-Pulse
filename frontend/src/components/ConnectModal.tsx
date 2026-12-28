import React, { useState, useEffect } from 'react';
import {
  X,
  Loader2,
  AlertCircle,
  CheckCircle,
  Link2,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  ExternalLink,
  Clock,
  RefreshCw,
  ArrowLeft,
  KeyRound
} from 'lucide-react';
import { PlatformCardData, PlatformType, VerificationChallengeData } from '../types';
import { extractUsername, detectPlatformFromUrl, PLATFORM_CONFIGS } from '../utils/platform';
import { api } from '../services/api';

interface ConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPlatform?: PlatformType;
  platforms?: PlatformCardData[];
  onConnect?: (platform: PlatformType, username: string) => Promise<void>;
  onSuccess?: () => void;
}

type WizardStep = 'input' | 'challenge' | 'success';

export const ConnectModal: React.FC<ConnectModalProps> = ({
  isOpen,
  onClose,
  defaultPlatform = 'leetcode',
  platforms = [],
  onConnect,
  onSuccess
}) => {
  const [step, setStep] = useState<WizardStep>('input');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType>(defaultPlatform);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Active challenge state
  const [challenge, setChallenge] = useState<VerificationChallengeData | null>(null);
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [isExpired, setIsExpired] = useState(false);

  // Reset or inspect verification status on modal open
  useEffect(() => {
    if (!isOpen) {
      setStep('input');
      setInputValue('');
      setError(null);
      setChallenge(null);
      setCopied(false);
      return;
    }

    setSelectedPlatform(defaultPlatform);
    setError(null);
    setCopied(false);

    const existing = platforms.find((p) => p.platform === defaultPlatform && p.connected);
    if (existing?.username) {
      setInputValue(existing.username);
    }

    // Check if there is already an active challenge for this platform
    checkExistingChallenge(defaultPlatform);
  }, [isOpen, defaultPlatform, platforms]);

  const checkExistingChallenge = async (platform: PlatformType) => {
    try {
      const status = await api.getVerificationStatus(platform);
      if (status.has_active_challenge && !status.is_verified && status.username) {
        const expiresAt = status.expires_at ? new Date(status.expires_at).getTime() : 0;
        const now = Date.now();
        if (expiresAt > now) {
          setChallenge({
            challenge_id: 'active',
            platform: status.platform,
            username: status.username,
            token: status.token_preview || '',
            expected_field: status.expected_field || (platform === 'leetcode' ? 'ReadMe' : 'Profile Bio / Settings'),
            instructions: status.instructions || '',
            profile_url: status.profile_url || '',
            expires_at: status.expires_at || new Date(now + 900000).toISOString(),
            attempts_remaining: status.attempts_remaining ?? 5
          });
          setInputValue(status.username);
          setStep('challenge');
        }
      }
    } catch {
      // If error checking status, default to input step cleanly
    }
  };

  // Countdown timer for active challenge
  useEffect(() => {
    if (!challenge || step !== 'challenge') return;

    const calculateRemaining = () => {
      const expiry = new Date(challenge.expires_at).getTime();
      const now = Date.now();
      const diffSeconds = Math.max(0, Math.floor((expiry - now) / 1000));
      setTimeRemaining(diffSeconds);
      setIsExpired(diffSeconds === 0);
    };

    calculateRemaining();
    const interval = setInterval(calculateRemaining, 1000);
    return () => clearInterval(interval);
  }, [challenge, step]);

  if (!isOpen) return null;

  const currentConfig = PLATFORM_CONFIGS.find(p => p.id === selectedPlatform) || PLATFORM_CONFIGS[0];
  const existingLinked = platforms.find((p) => p.platform === selectedPlatform && p.connected);
  const isVerifyMode = Boolean(existingLinked && !existingLinked.is_verified);
  const detectedUsername = extractUsername(selectedPlatform, inputValue);
  const isUrlInput = inputValue.trim().includes('/') || inputValue.trim().includes('.');

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    setError(null);

    // Auto-switch platform if the pasted URL belongs to a different supported platform
    const detected = detectPlatformFromUrl(val);
    if (detected && detected !== selectedPlatform) {
      setSelectedPlatform(detected);
    }
  };

  // Step 1b: Link Immediately as Unverified (Option B — Verify Later)
  const handleLinkNow = async () => {
    const cleanUsername = extractUsername(selectedPlatform, inputValue);
    if (!cleanUsername) {
      setError(`Please enter a valid ${currentConfig.name} profile link or username`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await api.linkPlatform(selectedPlatform, cleanUsername);
      if (onSuccess) await onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.message || `Failed to link ${currentConfig.name} account`);
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Start Challenge
  const handleStartVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = extractUsername(selectedPlatform, inputValue);
    if (!cleanUsername) {
      setError(`Please enter a valid ${currentConfig.name} profile link or username`);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const challengeData = await api.startVerification(selectedPlatform, cleanUsername);
      setChallenge(challengeData);
      setStep('challenge');
    } catch (err: any) {
      setError(err?.message || `Failed to initiate verification for ${currentConfig.name}`);
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Confirm Verification
  const handleConfirmVerification = async () => {
    if (!challenge) return;
    setLoading(true);
    setError(null);

    try {
      const result = await api.confirmVerification(selectedPlatform, challenge.token);
      if (result.verified) {
        setStep('success');
        if (onSuccess) {
          onSuccess();
        } else if (onConnect) {
          await onConnect(selectedPlatform, challenge.username);
        }
      } else {
        setError(result.message || 'Token not found on public profile. Please ensure it is saved and public.');
        if (challenge.attempts_remaining !== undefined && challenge.attempts_remaining > 0) {
          setChallenge(prev => prev ? { ...prev, attempts_remaining: prev.attempts_remaining - 1 } : null);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Verification check failed. Please ensure the token is saved in your profile.');
      if (challenge.attempts_remaining !== undefined && challenge.attempts_remaining > 0) {
        setChallenge(prev => prev ? { ...prev, attempts_remaining: Math.max(0, prev.attempts_remaining - 1) } : null);
      }
    } finally {
      setLoading(false);
    }
  };

  // Regenerate Token
  const handleResendChallenge = async () => {
    if (!challenge) return;
    setLoading(true);
    setError(null);

    try {
      const newChallenge = await api.resendVerification(selectedPlatform);
      setChallenge(newChallenge);
      setIsExpired(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to regenerate verification token');
    } finally {
      setLoading(false);
    }
  };

  // Cancel & return to input step
  const handleCancelChallenge = async () => {
    try {
      await api.cancelVerification(selectedPlatform);
    } catch {
      // Ignore cancel failure
    }
    setChallenge(null);
    setStep('input');
    setError(null);
  };

  const handleCopyToken = () => {
    if (!challenge?.token) return;
    navigator.clipboard.writeText(challenge.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#040510]/75 backdrop-blur-xl animate-liquid-reveal">
      <div className="glass-modal border-t sm:border border-white/15 rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-5 sm:p-6 relative max-h-[94vh] overflow-y-auto touch-scroll safe-bottom transition-all">
        {/* Mobile grab handle */}
        <div className="w-12 h-1 bg-[var(--border)] rounded-full mx-auto mb-3 sm:hidden" />

        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-3 right-3 sm:top-5 sm:right-5 p-2 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>

        {/* ================= STEP 1: INPUT PROFILE ================= */}
        {step === 'input' && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
              <h3 className="text-lg font-bold text-[var(--text)] tracking-tight">
                {isVerifyMode ? `Verify ${currentConfig.name} Ownership` : 'Connect Coding Profile'}
              </h3>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {isVerifyMode
                ? 'Verify ownership with a one-time profile code to include this account in leaderboards and evaluations.'
                : 'Link your profile handle to view your personal coding stats immediately. You can verify ownership anytime.'}
            </p>

            {/* Platform Selection */}
            <div className="grid grid-cols-2 gap-2 mt-4 sm:mt-5">
              {PLATFORM_CONFIGS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlatform(p.id);
                    setError(null);
                    checkExistingChallenge(p.id);
                  }}
                  className={`p-3 rounded-lg border text-xs font-semibold text-left transition-all min-h-[44px] active:scale-[0.98] ${
                    selectedPlatform === p.id
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)] shadow-sm'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:border-[var(--border)] hover:text-[var(--text)]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                if (isVerifyMode) {
                  handleStartVerification(e);
                } else {
                  e.preventDefault();
                  handleLinkNow();
                }
              }}
              className="mt-4 sm:mt-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-[var(--text)] mb-1.5">
                  {currentConfig.name} Profile Link or Username
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={inputValue}
                    onChange={handleInputChange}
                    placeholder={currentConfig.placeholder}
                    disabled={loading}
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="w-full px-3.5 py-2.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-base sm:text-sm text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)] transition-colors font-mono min-h-[44px]"
                  />
                </div>

                {inputValue.trim() && isUrlInput && detectedUsername && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/20 px-2.5 py-1.5 rounded-md font-mono">
                    <Link2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="text-[var(--muted)]">Detected Handle:</span>
                    <span className="text-[var(--text)] font-semibold">@{detectedUsername}</span>
                  </div>
                )}

                <p className="text-[11px] text-[var(--muted)] mt-1.5">
                  Paste URL (e.g. <span className="text-[var(--text)] font-mono">{currentConfig.exampleUrl}</span>) or your handle.
                </p>
              </div>

              {/* Security Hint */}
              <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>How Ownership Verification Works:</span>
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                  We&apos;ll give you a one-time code to paste into your {currentConfig.name}{' '}
                  {selectedPlatform === 'leetcode' ? 'ReadMe section' : 'profile settings'}. Save it, click Verify, and remove it right after.
                </p>
              </div>

              {/* Error Banner */}
              {error && (
                <div className="p-3 bg-[var(--danger)]/10 border border-[var(--danger)]/30 rounded-lg flex items-start gap-2.5 text-xs text-[var(--danger)]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 sm:gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-4 py-2.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors min-h-[44px] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !inputValue.trim()}
                  className="liquid-btn flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] hover:opacity-95 disabled:opacity-45 text-white transition-all shadow-[0_4px_16px_rgba(124,58,237,0.3)] min-h-[44px] active:scale-[0.98]"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin text-white" />}
                  <span>
                    {loading
                      ? isVerifyMode
                        ? 'Checking Profile...'
                        : 'Connecting...'
                      : isVerifyMode
                      ? 'Get Verification Code →'
                      : 'Connect Account →'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================= STEP 2: CHALLENGE DETAILS ================= */}
        {step === 'challenge' && challenge && (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 pr-10 pb-2 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
                  <h3 className="text-base sm:text-lg font-bold text-[var(--text)] tracking-tight">
                    Verify Ownership of @{challenge.username}
                  </h3>
                </div>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-[var(--accent)]/10 text-[var(--accent)] font-bold">
                  {challenge.platform}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)] mt-1.5">
                Add this temporary verification token to your public profile on {currentConfig.name} to confirm you own this handle.
              </p>
            </div>

            {/* Token Display Box */}
            <div className="bg-[var(--bg)] border-2 border-[var(--accent)]/40 rounded-xl p-3.5 sm:p-4 shadow-inner relative group">
              <span className="text-[10px] font-mono uppercase text-[var(--muted)] block mb-1">
                Your Verification Token:
              </span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-base sm:text-lg font-mono font-bold tracking-wider text-[var(--accent)] select-all break-all">
                  {challenge.token}
                </code>
                <button
                  type="button"
                  onClick={handleCopyToken}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 text-[var(--accent)] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 min-h-[36px]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Step-by-Step Instructions */}
            <div className="bg-[var(--bg)] border border-[var(--border)] rounded-xl p-3.5 text-xs space-y-2">
              <span className="font-semibold text-[var(--text)] block text-[11px] uppercase tracking-wider font-mono">
                Verification Steps:
              </span>
              <ol className="list-decimal list-inside space-y-1.5 text-[var(--muted)] leading-relaxed">
                <li>
                  Open your{' '}
                  <a
                    href={challenge.profile_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 font-medium"
                  >
                    {currentConfig.name} Profile Settings {challenge.platform === 'leetcode' ? '(ReadMe Section)' : ''}
                    <ExternalLink className="w-3 h-3 ml-0.5" />
                  </a>{' '}
                  in a new tab.
                </li>
                <li>
                  Paste the token above into your{' '}
                  <strong className="text-[var(--text)] font-semibold">{challenge.expected_field}</strong>.
                </li>
                <li>
                  Save your changes on {currentConfig.name}, then click <strong className="text-[var(--text)]">"Verify Ownership"</strong> below.
                </li>
              </ol>
              <p className="text-[10px] text-[var(--muted)]/80 italic pt-1 border-t border-[var(--border)]/50">
                You may remove or clear this token from your profile immediately after verification completes.
              </p>
            </div>

            {/* Timer & Attempt Telemetry */}
            <div className="flex items-center justify-between text-xs px-1">
              <div className={`flex items-center gap-1.5 font-mono ${isExpired ? 'text-[var(--danger)] font-bold' : 'text-[var(--muted)]'}`}>
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {isExpired ? 'Token Expired' : `Expires in: ${formatTimer(timeRemaining)}`}
                </span>
              </div>
              <div className="text-[11px] font-mono text-[var(--muted)]">
                Attempts remaining: <span className="font-bold text-[var(--text)]">{challenge.attempts_remaining ?? 5}</span>
              </div>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="p-3 bg-[var(--danger)]/10 border border-[var(--danger)]/30 rounded-lg flex items-start gap-2.5 text-xs text-[var(--danger)]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium">{error.replace(/\.\.+/g, '.')}</p>
                  <p className="text-[11px] opacity-80">
                    Make sure your {currentConfig.name} profile is public and saved, then wait 5 seconds before retrying.
                  </p>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={handleCancelChallenge}
                disabled={loading}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors min-h-[44px]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change Handle</span>
              </button>

              <div className="flex items-center gap-2">
                {isExpired ? (
                  <button
                    type="button"
                    onClick={handleResendChallenge}
                    disabled={loading}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[var(--surface)] hover:bg-[var(--border)] text-[var(--text)] border border-[var(--border)] transition-colors min-h-[44px]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Regenerate Token</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConfirmVerification}
                    disabled={loading || isExpired}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-[var(--primary)] hover:opacity-90 disabled:opacity-40 text-[var(--on-primary)] transition-all shadow-sm min-h-[44px] active:scale-[0.98]"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin text-[var(--on-primary)]" />}
                    <span>{loading ? 'Inspecting External Profile...' : 'Verify Ownership'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 3: VERIFICATION SUCCESS ================= */}
        {step === 'success' && challenge && (
          <div className="py-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent)]/15 border-2 border-[var(--accent)] flex items-center justify-center text-[var(--accent)] shadow-lg animate-bounce-short">
              <ShieldCheck className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-xl font-bold text-[var(--text)] tracking-tight">
                Ownership Verified!
              </h3>
              <p className="text-xs text-[var(--muted)] mt-1.5 max-w-sm mx-auto">
                Account <strong className="text-[var(--accent)] font-mono">@{challenge.username}</strong> on <span className="capitalize text-[var(--text)]">{challenge.platform}</span> has been cryptographically confirmed and linked to your profile.
              </p>
            </div>

            <div className="p-3 bg-[var(--bg)] border border-[var(--accent)]/30 rounded-xl text-xs text-[var(--text)] font-mono max-w-sm mx-auto">
              ✓ Initial statistics synchronized successfully
            </div>

            <div className="pt-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-8 py-2.5 rounded-lg text-xs sm:text-sm font-bold bg-[var(--primary)] hover:opacity-90 text-[var(--on-primary)] transition-all shadow-sm min-h-[44px] active:scale-[0.98]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
