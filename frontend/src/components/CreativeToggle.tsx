import React from 'react';

interface CreativeToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  'data-testid'?: string;
}

/**
 * Elastic iOS-inspired liquid toggle switch with smooth thumb morphing
 * and spring-back motion.
 */
export const CreativeToggle: React.FC<CreativeToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  size = 'md',
  disabled = false,
  'data-testid': testId
}) => {
  const isSm = size === 'sm';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      data-testid={testId}
      onClick={() => !disabled && onChange(!checked)}
      className={`group flex items-center justify-between gap-3 text-left transition-all rounded-xl focus:outline-none ${
        label ? 'w-full px-2.5 py-2 -mx-2.5 hover:bg-[var(--surface-hover)]/60' : ''
      } ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      {(label || description) && (
        <div className="min-w-0 flex-1">
          {label && (
            <div className="text-xs font-semibold text-[var(--text)] leading-snug">
              {label}
            </div>
          )}
          {description && (
            <div className="text-[11px] text-[var(--muted)] mt-0.5 leading-relaxed">
              {description}
            </div>
          )}
        </div>
      )}

      {/* Elastic Liquid Track */}
      <span
        className={`relative inline-flex shrink-0 items-center rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)]/45 group-focus-visible:ring-offset-2 ${
          isSm ? 'h-6 w-11 p-0.5' : 'h-7 w-13 p-0.5'
        } ${
          checked
            ? 'bg-gradient-to-r from-[var(--accent)] to-[var(--neon-violet)] border-transparent shadow-[0_4px_16px_rgba(124,58,237,0.32)]'
            : 'bg-[var(--surface-hover)] border-[var(--border)] shadow-inner'
        }`}
        style={{ width: isSm ? '44px' : '52px' }}
      >
        {/* Elastic Morphing Thumb */}
        <span
          className={`inline-block rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.22)] transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-x-125 ${
            isSm ? 'h-4 w-4' : 'h-5 w-5'
          } ${
            checked
              ? isSm
                ? 'translate-x-5'
                : 'translate-x-6'
              : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
};
