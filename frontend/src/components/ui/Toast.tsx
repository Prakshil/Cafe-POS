import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { useToastStore } from '../../store/useToastStore';

const config = {
  success: {
    icon: <CheckCircle2 className="w-5 h-5" />,
    accentColor: '#3DDC97',
    label: 'Success',
    textColor: 'text-success',
  },
  error: {
    icon: <AlertCircle className="w-5 h-5" />,
    accentColor: '#FF7A8A',
    label: 'Error',
    textColor: 'text-danger',
  },
  info: {
    icon: <Info className="w-5 h-5" />,
    accentColor: '#6CB6FF',
    label: 'Info',
    textColor: 'text-info',
  },
  warning: {
    icon: <AlertTriangle className="w-5 h-5" />,
    accentColor: '#F2C14E',
    label: 'Warning',
    textColor: 'text-warning',
  },
};

export function ToastContainer() {
  const { toasts, removeToast } = useToastStore();

  return (
    <div
      className="fixed top-4 right-4 z-[100] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const c = config[toast.type];
          const assertive = toast.type === 'error' || toast.type === 'warning';
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 60, y: -8 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, x: 60, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              role={assertive ? 'alert' : 'status'}
              aria-live={assertive ? 'assertive' : 'polite'}
              className="flex items-start gap-3 px-4 py-3 bg-surface-2 border border-edge border-l-[3px] rounded-xl shadow-soft-lg"
              style={{ borderLeftColor: c.accentColor }}
            >
              <span className={`mt-0.5 shrink-0 ${c.textColor}`} aria-hidden="true">{c.icon}</span>
              <div className="flex-1 min-w-0">
                <p className={`text-2xs font-semibold uppercase tracking-wide ${c.textColor} mb-0.5`}>
                  {c.label}
                </p>
                <p className="text-sm text-ink-primary leading-snug break-words">{toast.message}</p>
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="grid place-items-center w-7 h-7 -mr-1 -mt-0.5 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-3 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
