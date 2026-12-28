import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-4 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)]">
    <div className="w-10 h-10 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] flex items-center justify-center mb-3">
      {icon || <Inbox className="w-5 h-5" />}
    </div>
    <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
    {description && <p className="text-xs text-[var(--muted)] mt-1 max-w-sm">{description}</p>}
    {actionLabel && onAction && (
      <div className="mt-4">
        <Button variant="primary" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      </div>
    )}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load data', message, onRetry }) => (
  <div
    role="alert"
    className="flex flex-col items-center justify-center text-center py-8 px-4 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-muted)]"
  >
    <div className="w-10 h-10 rounded-xl bg-[var(--danger)]/15 text-[var(--danger)] flex items-center justify-center mb-3">
      <AlertTriangle className="w-5 h-5" />
    </div>
    <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
    <p className="text-xs text-[var(--muted)] mt-1 max-w-md">{message}</p>
    {onRetry && (
      <div className="mt-4">
        <Button variant="secondary" size="sm" onClick={onRetry} icon={<RefreshCw className="w-3.5 h-3.5" />}>
          Retry
        </Button>
      </div>
    )}
  </div>
);
