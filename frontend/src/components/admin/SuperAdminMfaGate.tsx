import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ShieldCheck, KeyRound, Lock, AlertCircle, CheckCircle2, Copy, LogOut, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';

interface SuperAdminMfaGateProps {
  mode: 'enroll' | 'verify';
  userEmail?: string;
  onCompleted: () => void;
  onLogout: () => void;
}

function extractSecretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') || '';
  } catch {
    return '';
  }
}

export const SuperAdminMfaGate: React.FC<SuperAdminMfaGateProps> = ({
  mode,
  userEmail,
  onCompleted,
  onLogout
}) => {
  const [step, setStep] = useState<'password' | 'qr' | 'backup-saved' | 'verify-challenge'>(
    mode === 'enroll' ? 'password' : 'verify-challenge'
  );
  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setStep(mode === 'enroll' ? 'password' : 'verify-challenge');
  }, [mode]);

  useEffect(() => {
    if (!totpUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(totpUri, { width: 200, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [totpUri]);

  const handleStartEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.mfa.startEnroll(password);
      setTotpUri(res.totpURI);
      setBackupCodes(res.backupCodes || []);
      setPassword('');
      setStep('qr');
    } catch (err: any) {
      setError(err?.message || 'Unable to start MFA enrollment.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.mfa.verifyEnroll(code.trim());
      setCode('');
      setTotpUri('');
      if (backupCodes.length > 0) {
        setStep('backup-saved');
      } else {
        onCompleted();
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.mfa.verifyChallenge(code.trim(), useBackupCode);
      setCode('');
      onCompleted();
    } catch (err: any) {
      setError(err?.message || 'Verification failed. Check your code and try again.');
    } finally {
      setLoading(false);
    }
  };

  const manualSecret = extractSecretFromUri(totpUri);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl border border-[var(--border)] p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent)]/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
            </div>
            <div>
              <h1 className="text-base font-bold font-sans">Super Admin MFA Required</h1>
              <p className="text-xs text-[var(--muted)]">{userEmail || 'Protected administrative session'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="text-xs text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--border)]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-[var(--danger)]/10 border border-[var(--danger)]/25 text-[var(--danger)] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {step === 'password' && (
          <form onSubmit={handleStartEnroll} className="space-y-4">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Super Admin accounts require Two-Factor Authentication (TOTP). Confirm your password to generate your authenticator setup key.
            </p>
            <div>
              <label htmlFor="mfa-enroll-password" className="block text-xs font-semibold mb-1">
                Current Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="mfa-enroll-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2.5 text-xs min-h-[44px]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[var(--accent)] text-white rounded-xl text-xs font-bold min-h-[44px] disabled:opacity-50"
            >
              {loading ? 'Generating Setup...' : 'Continue to Authenticator Setup'}
            </button>
          </form>
        )}

        {step === 'qr' && (
          <form onSubmit={handleVerifyEnroll} className="space-y-4">
            <p className="text-xs text-[var(--muted)]">
              Scan this QR code with your authenticator app or enter the manual setup key, then enter the 6-digit code to activate MFA.
            </p>
            {qrDataUrl && (
              <div className="flex justify-center p-3 bg-white rounded-xl border border-[var(--border)]">
                <img src={qrDataUrl} alt="Authenticator QR Code" className="w-44 h-44" />
              </div>
            )}
            {manualSecret && (
              <div className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Manual Setup Key</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(manualSecret);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="text-[10px] text-[var(--accent)] flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <code className="block text-xs font-mono break-all select-all" data-testid="mfa-manual-secret">
                  {manualSecret}
                </code>
              </div>
            )}
            <div>
              <label htmlFor="mfa-enroll-code" className="block text-xs font-semibold mb-1">
                6-Digit Verification Code
              </label>
              <input
                id="mfa-enroll-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="000000"
                className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl px-3 py-2.5 text-sm font-mono tracking-widest min-h-[44px]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[var(--accent)] text-white rounded-xl text-xs font-bold min-h-[44px] disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Activate MFA'}
            </button>
          </form>
        )}

        {step === 'backup-saved' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[var(--ok)] text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>MFA Activated! Save your single-use recovery codes now.</span>
            </div>
            <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] font-mono text-xs" data-testid="mfa-backup-codes">
              {backupCodes.map((bc) => (
                <div key={bc} className="px-2 py-1 rounded bg-[var(--bg)] border border-[var(--border)] text-center select-all">
                  {bc}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setBackupCodes([]);
                onCompleted();
              }}
              className="w-full py-2.5 px-4 bg-[var(--accent)] text-white rounded-xl text-xs font-bold min-h-[44px]"
            >
              I Have Saved My Recovery Codes
            </button>
          </div>
        )}

        {step === 'verify-challenge' && (
          <form onSubmit={handleVerifyChallenge} className="space-y-4">
            <p className="text-xs text-[var(--muted)]">
              Enter the 6-digit code from your authenticator app{useBackupCode ? ' or one of your single-use recovery codes' : ''} to unlock Super Admin access.
            </p>
            <div>
              <label htmlFor="mfa-challenge-code" className="block text-xs font-semibold mb-1">
                {useBackupCode ? 'Recovery Backup Code' : 'Authenticator Code'}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="mfa-challenge-code"
                  type="text"
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={useBackupCode ? 'Enter backup code' : '000000'}
                  className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2.5 text-sm font-mono min-h-[44px]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[var(--accent)] text-white rounded-xl text-xs font-bold min-h-[44px] disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Continue'}
            </button>
            <button
              type="button"
              onClick={() => {
                setUseBackupCode(!useBackupCode);
                setCode('');
                setError(null);
              }}
              className="w-full text-xs text-[var(--accent)] hover:underline flex items-center justify-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              {useBackupCode ? 'Use authenticator TOTP code instead' : 'Use a recovery backup code instead'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
