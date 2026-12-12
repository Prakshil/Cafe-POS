import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, Zap, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuthStore } from '../../store/useAuthStore';
import { useToastStore } from '../../store/useToastStore';
import { getErrorMessage } from '../../lib/errors';

const highlights = [
  'Live floor and kitchen sync',
  'Self-order with UPI payments',
  'Session and revenue reporting',
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const login = useAuthStore((s) => s.login);
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      const user = useAuthStore.getState().user;
      addToast('success', `Welcome back, ${user?.name || user?.email}!`);
      const roleRoutes: Record<string, string> = {
        ADMIN: '/admin',
        WAITER: '/waiter',
        KITCHEN: '/kitchen',
        CASHIER: '/cashier',
      };
      navigate(roleRoutes[user?.role || 'WAITER'] || '/');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Login failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-surface-0">
      {/* ── Brand panel ── */}
      <motion.aside
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="hidden lg:flex lg:w-[46%] flex-col justify-between p-12 relative overflow-hidden border-r border-edge bg-surface-1"
        aria-label="About Indus POS"
      >
        <div className="absolute inset-0 dot-grid opacity-40 pointer-events-none" />
        <div
          className="absolute -top-32 -right-24 w-96 h-96 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(233,162,59,0.18), transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 bg-brand rounded-xl grid place-items-center shadow-soft">
            <Zap className="w-5 h-5 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div>
            <p className="text-base font-semibold text-ink-primary leading-tight">Indus POS</p>
            <p className="text-xs text-ink-muted">Café operations</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="font-display text-4xl xl:text-5xl font-semibold leading-[1.08] tracking-tight text-ink-primary">
            Run the café,
            <br />
            <span className="text-brand">not the chaos.</span>
          </h1>
          <p className="mt-5 text-base text-ink-secondary leading-relaxed">
            One system for the floor, the kitchen, the counter, and the customer — built to stay out of your way during a rush.
          </p>

          <ul className="mt-8 space-y-3">
            {highlights.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-ink-secondary">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-ink-muted">
          <span className="status-dot active" aria-hidden="true" />
          All systems operational
        </div>
      </motion.aside>

      {/* ── Sign-in form ── */}
      <main className="flex-1 flex items-center justify-center px-6 py-12 sm:px-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm"
        >
          <div className="lg:hidden flex items-center gap-2.5 mb-10">
            <div className="w-9 h-9 bg-brand rounded-xl grid place-items-center">
              <Zap className="w-4 h-4 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <span className="text-base font-semibold text-ink-primary">Indus POS</span>
          </div>

          <div className="mb-7">
            <h2 className="font-display text-2xl font-semibold text-ink-primary">Sign in</h2>
            <p className="mt-1.5 text-sm text-ink-muted">Use your staff account to continue.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@cafepos.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              icon={<Mail className="w-4 h-4" />}
              error={error && !email ? 'Email is required' : undefined}
              required
            />
            <Input
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              icon={<Lock className="w-4 h-4" />}
              error={error && !password ? 'Password is required' : undefined}
              required
            />

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
                className="flex items-start gap-2.5 px-3.5 py-2.5 bg-danger-pale border border-danger/30 rounded-lg"
              >
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-danger shrink-0" aria-hidden="true" />
                <p className="text-sm text-danger font-medium">{error}</p>
              </motion.div>
            )}

            <Button
              type="submit"
              loading={loading}
              className="w-full mt-1"
              size="lg"
              icon={!loading ? <ArrowRight className="w-4 h-4" /> : undefined}
            >
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-muted">
            Received an invite?{' '}
            <a href="/set-password" className="text-brand hover:text-brand-light font-medium transition-colors">
              Set your password
            </a>
          </p>
        </motion.div>
      </main>
    </div>
  );
}
