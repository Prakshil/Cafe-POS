import { useEffect, useState } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '../ui/Button';
import { formatCurrency } from '../../lib/formatters';

interface UpiQrModalProps {
  upiData: string | null;
  amount: number;
  onClose: () => void;
  /** When provided, shows a demo "mark as paid" action (no real PSP). */
  onConfirmDemo?: () => Promise<void> | void;
}

export default function UpiQrModal({ upiData, amount, onClose, onConfirmDemo }: UpiQrModalProps) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!upiData) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [upiData, onClose]);

  if (!upiData) return null;

  return (
    <AnimatePresence>
      <div key="upi-qr-modal" className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
          aria-hidden="true"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 16 }}
          role="dialog"
          aria-modal="true"
          aria-label="Scan to pay with UPI"
          className="relative w-full max-w-sm bg-surface-1 border border-edge rounded-2xl shadow-modal overflow-hidden text-center"
        >
          <div className="px-5 py-4 flex items-center justify-between border-b border-edge">
            <h3 className="text-base font-semibold text-ink-primary">Scan to pay UPI</h3>
            <button
              onClick={onClose}
              aria-label="Close QR code"
              className="grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-3 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-8 pb-10 flex flex-col items-center">
            <h4 className="text-2xs font-semibold text-ink-muted uppercase tracking-wide mb-1">
              Amount to pay
            </h4>
            <div className="text-3xl font-display font-semibold text-ink-primary mb-6">
              {formatCurrency(amount)}
            </div>

            <div className="p-4 bg-white border border-gray-200 rounded-2xl shadow-sm inline-block">
              <QRCodeSVG
                value={upiData}
                size={200}
                bgColor={"#FFFFFF"}
                fgColor={"#000000"}
                level={"H"}
                includeMargin={false}
                aria-label="UPI payment QR code"
              />
            </div>

            <p className="mt-6 text-sm text-ink-secondary max-w-xs mx-auto leading-relaxed">
              Scan this QR code with PhonePe, GPay, Paytm, or any UPI app to complete your payment.
            </p>

            {onConfirmDemo && (
              <div className="mt-5 w-full">
                <p className="text-xs text-ink-muted mb-2">No real UPI app? Use demo confirmation.</p>
                <Button
                  className="w-full"
                  icon={<CheckCircle2 className="w-4 h-4" />}
                  loading={confirming}
                  onClick={async () => {
                    try {
                      setConfirming(true);
                      await onConfirmDemo();
                    } finally {
                      setConfirming(false);
                    }
                  }}
                >
                  Simulate UPI payment (demo)
                </Button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
