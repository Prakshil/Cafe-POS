import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Info } from 'lucide-react';
import { Button } from './Button';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
  danger?: boolean;
}

export function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmLabel = 'Confirm', loading, danger = true }: ConfirmModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div key="confirm-modal" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ type: 'spring', damping: 30, stiffness: 380 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="relative bg-surface-1 border border-edge rounded-2xl w-full max-w-md p-6 shadow-modal"
          >
            <div className="flex items-start gap-4">
              <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                danger ? 'bg-danger-pale border-danger/30' : 'bg-brand-pale border-brand/30'
              }`}>
                {danger
                  ? <AlertTriangle className="w-5 h-5 text-danger" aria-hidden="true" />
                  : <Info className="w-5 h-5 text-brand" aria-hidden="true" />
                }
              </div>
              <div className="pt-0.5">
                <h3 id="confirm-title" className="text-base font-semibold text-ink-primary">
                  {title}
                </h3>
                <p id="confirm-message" className="mt-1.5 text-sm text-ink-secondary leading-relaxed">{message}</p>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <Button variant="ghost" onClick={onClose} className="flex-1 border border-edge" autoFocus>
                Cancel
              </Button>
              <Button
                variant={danger ? 'danger' : 'primary'}
                onClick={onConfirm}
                loading={loading}
                className="flex-1"
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
