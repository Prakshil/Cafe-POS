import { Outlet, useNavigate, NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Map, ClipboardList, LogOut, Zap } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import BranchSelector from '../shared/BranchSelector';
import { useSSE } from '../../hooks/useSSE';
import { useToastStore } from '../../store/useToastStore';

export default function WaiterLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);

  useSSE({
    onOrderReadyToServe: (payload) => {
      const message = payload?.message || `Order #${payload?.orderNumber || ''} is ready to serve`;
      addToast('info', message);
    },
    onPaymentConfirmed: (payload) => {
      if (payload?.source === 'ONLINE_SELF_ORDER') {
        addToast('success', payload?.message || `Online payment received for order #${payload?.orderNumber || ''}`);
      }
    },
  });

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-3 min-h-[40px] text-sm font-medium rounded-lg transition-colors ${
      isActive
        ? 'bg-surface-3 text-ink-primary'
        : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-2'
    }`;

  return (
    <div className="min-h-screen bg-surface-0">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-brand focus:text-brand-fg focus:font-medium"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-edge bg-surface-1 px-4 sm:px-6">
        <div className="flex items-center justify-between gap-3 h-16">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-sm font-semibold text-ink-primary whitespace-nowrap">Indus POS</span>
              <span className="text-2xs font-semibold tracking-wide uppercase text-brand">Waiter</span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5" aria-label="Waiter">
            <NavLink to="/waiter" end className={navLinkClass}>
              <Map className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Floor view</span>
            </NavLink>
            <NavLink to="/waiter/orders" className={navLinkClass}>
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">My orders</span>
            </NavLink>
          </nav>

          <div className="flex items-center gap-3">
            <BranchSelector />
            <span className="text-sm font-medium text-ink-secondary hidden md:block truncate max-w-[140px]">
              {user?.name || user?.email}
            </span>
            <button
              onClick={async () => { await logout(); navigate('/login'); }}
              aria-label="Log out"
              className="grid place-items-center w-10 h-10 rounded-lg border border-edge text-ink-muted hover:text-danger hover:border-danger/50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <motion.main
        id="main-content"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="mx-auto w-full max-w-[1600px] p-4 sm:p-6"
      >
        <Outlet />
      </motion.main>
    </div>
  );
}
