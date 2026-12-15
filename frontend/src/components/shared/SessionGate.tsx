import { motion, AnimatePresence } from 'framer-motion';
import { Clock, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useSSE } from '../../hooks/useSSE';
import { useToastStore } from '../../store/useToastStore';

interface SessionGateProps {
  hasSession: boolean;
  onSessionOpened?: () => void;
}

export default function SessionGate({ hasSession, onSessionOpened }: SessionGateProps) {
  const [connected, setConnected] = useState(true);
  const [sessionClosing, setSessionClosing] = useState(false);
  const [closingMessage, setClosingMessage] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  useSSE({
    onSessionOpened: () => {
      addToast('success', 'Session opened. You can now take orders.');
      onSessionOpened?.();
    },
    onSessionClosing: (data) => {
      setSessionClosing(true);
      setClosingMessage(data.message || 'Session is closing…');
      addToast('warning', data.message || 'Session is closing…');
    },
    onSessionClosed: () => {
      setSessionClosing(false);
      addToast('info', 'Session has been closed.');
    },
    onConnected: () => setConnected(true),
    onDisconnected: () => setConnected(false),
  });

  return (
    <>
      {/* SSE connection indicator */}
      <div
        className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3 py-2 rounded-full text-xs font-medium border transition-colors ${
          connected
            ? 'bg-surface-2 border-success/30 text-success'
            : 'bg-danger-pale border-danger/30 text-danger'
        }`}
        role="status"
        aria-live="polite"
      >
        {connected ? <Wifi className="w-3.5 h-3.5" aria-hidden="true" /> : <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />}
        {connected ? 'Live' : 'Reconnecting…'}
      </div>

      {/* Session closing banner */}
      <AnimatePresence>
        {sessionClosing && (
          <motion.div
            key="session-closing"
            initial={{ opacity: 0, y: -60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -60 }}
            className="fixed top-0 left-0 right-0 z-50 bg-warning-pale border-b border-warning/40 px-6 py-3 flex items-center gap-3"
            role="alert"
          >
            <Clock className="w-5 h-5 text-warning animate-pulse" aria-hidden="true" />
            <p className="text-sm font-medium text-warning">{closingMessage} Please complete current orders.</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* No active session overlay */}
      <AnimatePresence>
        {!hasSession && (
          <motion.div
            key="session-gate"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="session-gate-title"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-surface-1 border border-edge rounded-2xl p-8 text-center max-w-sm w-full shadow-modal"
            >
              <div className="w-16 h-16 bg-surface-2 rounded-full flex items-center justify-center mx-auto mb-5">
                <Clock className="w-8 h-8 text-brand" aria-hidden="true" />
              </div>
              <h2 id="session-gate-title" className="font-display text-xl font-semibold text-ink-primary mb-2">
                No active session
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Waiting for an admin to open a session. This screen updates automatically.
              </p>
              <div className="mt-6 flex gap-1.5 justify-center" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <motion.div
                    key={i}
                    className="w-2 h-2 rounded-full bg-brand"
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.2 }}
                  />
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
