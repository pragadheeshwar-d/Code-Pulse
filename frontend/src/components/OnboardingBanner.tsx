import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, X } from 'lucide-react';
import { api, type OnboardingState } from '../services/api';

interface OnboardingBannerProps {
  hasConnectedPlatform: boolean;
  onConnectPlatform: () => void;
  onOpenInstitution: () => void;
  onOpenProfile: () => void;
}

export const OnboardingBanner: React.FC<OnboardingBannerProps> = ({
  hasConnectedPlatform,
  onConnectPlatform,
  onOpenInstitution,
  onOpenProfile
}) => {
  const [state, setState] = useState<OnboardingState | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getOnboarding()
      .then((res) => {
        if (active) setState(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (dismissed || !state || state.is_completed) return null;

  const doneProfile = state.completed_steps.includes('profile');
  const donePlatform = hasConnectedPlatform || state.completed_steps.includes('platforms');
  const doneInst = state.skipped_institution || state.completed_steps.includes('institution');

  const handleComplete = async (skipInst = false) => {
    const next: OnboardingState = {
      current_step: 'dashboard',
      completed_steps: Array.from(new Set([...state.completed_steps, 'profile', ...(hasConnectedPlatform ? ['platforms'] : [])])),
      skipped_institution: skipInst || state.skipped_institution,
      is_completed: true
    };
    setState(next);
    setDismissed(true);
    try {
      await api.updateOnboarding(next);
    } catch {}
  };

  return (
    <div className="glass-card rounded-2xl p-4 border border-[var(--accent)]/30 mb-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--accent)]">
            Getting Started with CodePulse
          </h3>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Complete your optional setup checklist or skip straight to your dashboard.
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleComplete(true)}
          aria-label="Dismiss onboarding"
          className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--text)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={onOpenProfile}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--text)]"
        >
          {doneProfile ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Circle className="w-3.5 h-3.5 text-[var(--muted)]" />}
          <span>1. Complete Profile</span>
        </button>
        <button
          type="button"
          onClick={onConnectPlatform}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--text)]"
        >
          {donePlatform ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Circle className="w-3.5 h-3.5 text-[var(--muted)]" />}
          <span>2. Connect Coding Platforms</span>
        </button>
        <button
          type="button"
          onClick={onOpenInstitution}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--text)]"
        >
          {doneInst ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Circle className="w-3.5 h-3.5 text-[var(--muted)]" />}
          <span>3. Join Institution (Optional)</span>
        </button>
        <button
          type="button"
          onClick={() => handleComplete(true)}
          className="ml-auto text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)] underline"
        >
          Skip & Finish
        </button>
      </div>
    </div>
  );
};
