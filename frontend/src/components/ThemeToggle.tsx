import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../utils/theme';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

/**
 * Clean toggle switch only (no Light/Dark text labels) with elastic thumb.
 */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, className = '' }) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to Light Mode (D)' : 'Switch to Dark Mode (D)'}
      data-testid="theme-toggle"
      className={`group relative inline-flex items-center p-0.5 rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        compact ? 'w-11 h-6' : 'w-12 h-7'
      } ${
        isDark
          ? 'bg-gradient-to-r from-[#4F46E5] to-[#8B5CF6] border-[var(--accent)]/45 shadow-[0_2px_12px_rgba(139,92,246,0.28)]'
          : 'bg-gradient-to-r from-[#CBD5E1] to-[#E2E8F0] border-[var(--border)] shadow-inner'
      } ${className}`}
    >
      <span
        className={`inline-flex items-center justify-center rounded-full bg-white shadow-sm transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-x-110 ${
          compact ? 'w-4.5 h-4.5' : 'w-5 h-5'
        } ${
          isDark
            ? compact
              ? 'translate-x-5 text-[#6D28D9]'
              : 'translate-x-5 text-[#6D28D9]'
            : 'translate-x-0.5 text-[#D97706]'
        }`}
        style={{ width: compact ? '18px' : '20px', height: compact ? '18px' : '20px' }}
      >
        {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
      </span>
    </button>
  );
};
