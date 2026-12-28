import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: 'Something went wrong while rendering this view.'
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[ErrorBoundary]', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[320px] flex items-center justify-center p-6">
          <div className="glass-card rounded-2xl p-6 max-w-md w-full text-center space-y-4 border border-[var(--border)]">
            <div className="mx-auto w-11 h-11 rounded-full bg-rose-500/15 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Unable to display view</h2>
              <p className="text-xs text-[var(--muted)] mt-1">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="liquid-btn inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--accent)]/40 text-xs font-semibold text-[var(--text)]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
