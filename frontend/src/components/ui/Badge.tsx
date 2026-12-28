import React from 'react';

export type BadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const badgeStyles: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--surface-hover)] text-[var(--muted)] border-[var(--border-subtle)]',
  accent: 'bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--accent)]/30',
  success: 'bg-[var(--success-muted)] text-[var(--success)] border-[var(--success)]/30',
  warning: 'bg-[var(--warning-muted)] text-[var(--warning)] border-[var(--warning)]/30',
  danger: 'bg-[var(--danger-muted)] text-[var(--danger)] border-[var(--danger)]/30',
  info: 'bg-[var(--info-muted)] text-[var(--info)] border-[var(--info)]/30',
};

export const Badge: React.FC<BadgeProps> = ({ variant = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border whitespace-nowrap ${badgeStyles[variant]} ${className}`}
  >
    {children}
  </span>
);
