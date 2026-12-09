import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  closing?: boolean;
}

interface ToastContextType {
  showToast: (toast: Omit<ToastMessage, 'id' | 'closing'>) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.map(t => (t.id === id ? { ...t, closing: true } : t)));
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 280);
  }, []);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id' | 'closing'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev.slice(-3), { ...toast, id, closing: false }]);
    setTimeout(() => {
      removeToast(id);
    }, 3600);
  }, [removeToast]);

  const success = useCallback((title: string, description?: string) => {
    showToast({ type: 'success', title, description });
  }, [showToast]);

  const error = useCallback((title: string, description?: string) => {
    showToast({ type: 'error', title, description });
  }, [showToast]);

  const info = useCallback((title: string, description?: string) => {
    showToast({ type: 'info', title, description });
  }, [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, info }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-3"
      >
        {toasts.map(toast => {
          const accentBar =
            toast.type === 'success'
              ? 'bg-[var(--neon-emerald)]'
              : toast.type === 'error'
                ? 'bg-[var(--danger)]'
                : 'bg-[var(--accent)]';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto glass-modal relative overflow-hidden flex items-start gap-3 p-3.5 pl-4 rounded-2xl shadow-2xl text-xs text-[var(--text)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                toast.closing
                  ? 'opacity-0 translate-x-6 scale-95'
                  : 'opacity-100 translate-x-0 scale-100 animate-liquid-reveal'
              }`}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1 ${accentBar}`} aria-hidden="true" />

              {toast.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-[var(--neon-emerald)] shrink-0 mt-0.5" />
              )}
              {toast.type === 'error' && (
                <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
              )}
              {toast.type === 'info' && (
                <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-[var(--text)]">{toast.title}</p>
                {toast.description && (
                  <p className="text-[11px] text-[var(--muted)] mt-0.5 font-mono leading-relaxed">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                className="liquid-btn text-[var(--muted)] hover:text-[var(--text)] p-1 rounded-lg hover:bg-[var(--surface-hover)] transition"
                aria-label="Close notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
