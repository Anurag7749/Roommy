import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircleIcon, CheckCircleIcon, CloseIcon, InfoIcon } from './Icons';

const ToastContext = createContext(null);

const TONE_STYLES = {
  success: {
    container: 'border-emerald-200 bg-surface text-ink',
    icon: 'text-emerald-600',
    Icon: CheckCircleIcon,
  },
  error: {
    container: 'border-red-200 bg-surface text-ink',
    icon: 'text-red-600',
    Icon: AlertCircleIcon,
  },
  warning: {
    container: 'border-amber-200 bg-surface text-ink',
    icon: 'text-amber-600',
    Icon: AlertCircleIcon,
  },
  info: {
    container: 'border-accent-border bg-surface text-ink',
    icon: 'text-accent',
    Icon: InfoIcon,
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    ({ title, message, tone = 'info', duration = 4200 }) => {
      const id = ++idRef.current;
      setToasts((prev) => [...prev.slice(-4), { id, title, message, tone }]);
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss],
  );

  const api = useMemo(
    () => ({
      show,
      dismiss,
      success: (message, title) => show({ message, title, tone: 'success' }),
      error: (message, title) => show({ message, title, tone: 'error', duration: 5500 }),
      warning: (message, title) => show({ message, title, tone: 'warning' }),
      info: (message, title) => show({ message, title, tone: 'info' }),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const style = TONE_STYLES[toast.tone] || TONE_STYLES.info;
          const Icon = style.Icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-control border p-3.5 shadow-popover rm-animate-toast ${style.container}`}
            >
              <Icon size={18} className={`mt-0.5 ${style.icon}`} />
              <div className="min-w-0 flex-1 text-sm">
                {toast.title ? <p className="font-semibold text-ink">{toast.title}</p> : null}
                <p className="text-ink-secondary">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded p-1 text-ink-muted hover:bg-navy-soft hover:text-ink"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
