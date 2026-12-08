import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../utils/theme';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

/**
 * Tactile Light/Dark toggle switch with elastic sliding thumb.
 */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, className = '' }) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  if (compact) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        data-testid="theme-toggle"
        className={`group relative inline-flex items-center w-12 h-7 p-1 rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isDark
            ? 'bg-gradient-to-r from-[#312E81] to-[#6D28D9] border-[var(--accent)]/40'
            : 'bg-gradient-to-r from-[#E0E7FF] to-[#EDE9FE] border-[var(--border)]'
        } ${className}`}
      >
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full shadow-sm transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 ${
            isDark
              ? 'translate-x-5 bg-[#F8FAFC] text-[#4F46E5]'
              : 'translate-x-0 bg-white text-[#D97706]'
          }`}
        >
          {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to Light Mode (D)' : 'Switch to Dark Mode (D)'}
      data-testid="theme-toggle"
      className={`group inline-flex items-center gap-2 px-2 py-1 rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isDark
          ? 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/50'
          : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/50'
      } ${className}`}
    >
      <span className="text-[11px] font-mono font-semibold text-[var(--muted)] pl-1">
        {isDark ? 'Dark' : 'Light'}
      </span>
      <span
        className={`relative inline-flex items-center w-11 h-6 p-0.5 rounded-full transition-colors duration-500 ${
          isDark
            ? 'bg-gradient-to-r from-[#4F46E5] to-[#8B5CF6]'
            : 'bg-gradient-to-r from-[#CBD5E1] to-[#E2E8F0]'
        }`}
      >
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full shadow-sm transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-x-110 ${
            isDark
              ? 'translate-x-5 bg-white text-[#6D28D9]'
              : 'translate-x-0 bg-white text-[#D97706]'
          }`}
        >
          {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
        </span>
      </span>
    </button>
  );
};
