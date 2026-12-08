import React, { useEffect } from 'react';
import { X, Keyboard } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}> = [
  {
    title: 'Navigation & Search',
    items: [
      { keys: ['⌘K', '/'], label: 'Open global search & command palette' },
      { keys: ['G', 'D'], label: 'Go to Dashboard' },
      { keys: ['G', 'P'], label: 'Go to Problems' },
      { keys: ['G', 'A'], label: 'Go to Analytics' },
      { keys: ['G', 'C'], label: 'Go to Contests' },
      { keys: ['Alt', '1–4'], label: 'Quick switch Dashboard, Problems, Analytics, Contests' }
    ]
  },
  {
    title: 'Workspace & Appearance',
    items: [
      { keys: ['[', 'B'], label: 'Expand / collapse Glassy Sidebar' },
      { keys: ['D', '⇧T'], label: 'Toggle Light / Dark theme' },
      { keys: ['?'], label: 'Open / close keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close open modal, palette, or drawer' }
    ]
  }
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--overlay-bg)] backdrop-blur-xl animate-liquid-reveal"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      data-testid="keyboard-shortcuts-modal"
    >
      <div
        className="glass-modal w-full max-w-lg rounded-3xl p-6 sm:p-7 relative text-[var(--text)]"
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close keyboard shortcuts"
          className="liquid-btn absolute top-4 right-4 p-2 rounded-xl text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-muted)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
            <Keyboard className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-[var(--text)]">
              Keyboard Shortcuts
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Navigate CodePulse effortlessly without leaving the keyboard
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {SHORTCUT_GROUPS.map(group => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--muted)]">
                {group.title}
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--glass-pill-bg)] border border-[var(--border)] px-3.5">
                {group.items.map(item => (
                  <div key={item.label} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <span className="text-[var(--text)]">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && <span className="text-[10px] text-[var(--muted)]">/</span>}
                          <kbd className="px-2 py-0.5 text-[11px] font-mono">{k}</kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
