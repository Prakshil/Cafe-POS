import { Outlet, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChefHat, LogOut, Zap } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useState, useEffect } from 'react';
import BranchSelector from '../shared/BranchSelector';
import { useSSE } from '../../hooks/useSSE';
import { useToastStore } from '../../store/useToastStore';

export default function KitchenLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const i = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(i);
  }, []);

  useSSE({
    onPaymentConfirmed: (payload) => {
      if (payload?.source === 'ONLINE_SELF_ORDER') {
        addToast('success', payload?.message || `Online payment received for order #${payload?.orderNumber || ''}`);
      }
    },
    onOrderReadyToServe: (payload) => {
      addToast('info', payload?.message || `Waiter notified: order #${payload?.orderNumber || ''} is ready to serve`);
    },
  });

  const userInitial = (user?.name || 'K')[0].toUpperCase();
  const timeParts = time.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).split(':');

  return (
    <div className="min-h-screen flex bg-surface-0">
      <aside className="w-16 flex flex-col items-center py-5 shrink-0 border-r border-edge bg-surface-1">
        <div className="w-9 h-9 bg-brand rounded-lg flex items-center justify-center mb-8">
          <Zap className="w-5 h-5 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
        </div>

        <div className="flex-1 flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 bg-brand-pale border border-brand/30 rounded-lg flex items-center justify-center text-brand"
            title="Kitchen queue"
          >
            <ChefHat className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div className="font-mono text-xs text-ink-muted text-center leading-tight tabular-nums" aria-label="Current time">
            {timeParts[0]}:{timeParts[1]}
            <br />
            <span className="text-brand">{timeParts[2]}</span>
          </div>
          <div
            className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center text-brand-fg text-xs font-semibold"
            title={user?.name || user?.email || 'Kitchen'}
          >
            {userInitial}
          </div>
          <button
            onClick={async () => { await logout(); navigate('/login'); }}
            className="grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:text-danger hover:bg-surface-2 transition-colors"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <header className="border-b border-edge bg-surface-1 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm font-semibold text-ink-primary whitespace-nowrap">Indus POS</span>
            <span className="text-2xs font-semibold tracking-wide uppercase text-brand">Kitchen</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2">
              <span className="status-dot active" aria-hidden="true" />
              <span className="text-2xs font-semibold uppercase tracking-wide text-success">Live queue</span>
            </div>
            <BranchSelector />
          </div>
        </header>

        <motion.main
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex-1 p-4 sm:p-6 overflow-auto"
        >
          <Outlet />
        </motion.main>
      </div>
    </div>
  );
}
