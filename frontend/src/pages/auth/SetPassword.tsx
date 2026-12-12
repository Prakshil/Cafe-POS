import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Shield, Zap, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useToastStore } from '../../store/useToastStore';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';

const requirements = [
  'At least 8 characters',
  'Mix of upper and lower case',
  'At least one number or symbol',
];

export default function SetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();

  let roleFromToken = '';
  try {
    if (token) {
      const payload = JSON.parse(atob(token.split('.')[1]));
      roleFromToken = payload.role || '';
    }
  } catch { /* ignore malformed token */ }

  const getStrength = (p: string) => {
    let s = 0;
    if (p.length >= 6) s++;
    if (p.length >= 8) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/[0-9]/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p)) s++;
    return s;
  };

  const strength = getStrength(password);
  const strengthLabels = ['', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'];
  const strengthBar = [
    '',
    'bg-danger',
    'bg-warning',
    'bg-warning',
    'bg-success',
    'bg-success',
  ];
  const strengthText = [
    '',
    'text-danger',
    'text-warning',
    'text-warning',
    'text-success',
    'text-success',
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) { setError('Passwords do not match'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      await api.post('/auth/set-password', { token, password, confirmPassword });
      addToast('success', 'Password set successfully! You can now log in.');
      navigate('/login');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to set password'));
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-0 px-6">
        <div className="w-full max-w-sm text-center bg-surface-1 border border-edge rounded-2xl p-8 shadow-soft-lg">
          <div className="w-12 h-12 bg-danger-pale border border-danger/30 rounded-xl grid place-items-center mx-auto mb-5">
            <Shield className="w-6 h-6 text-danger" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary mb-1.5">Invalid invite link</h2>
          <p className="text-sm text-ink-muted mb-6 leading-relaxed">
            This invite link is invalid or has expired. Ask an admin for a new invite.
          </p>
          <Button onClick={() => navigate('/login')} className="w-full">
            Go to sign in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-surface-0">
      {/* ── Brand panel ── */}
      <motion.aside
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="hidden lg:flex lg:w-[46%] flex-col justify-between p-12 relative overflow-hidden border-r border-edge bg-surface-1"
        aria-label="About account security"
      >
        <div className="absolute inset-0 dot-grid opacity-40 pointer-events-none" />
        <div
          className="absolute -top-32 -left-24 w-96 h-96 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(61,220,151,0.16), transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 bg-brand rounded-xl grid place-items-center shadow-soft">
            <Zap className="w-5 h-5 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <p className="text-base font-semibold text-ink-primary">Indus POS</p>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="font-display text-4xl xl:text-5xl font-semibold leading-[1.08] tracking-tight text-ink-primary">
            Set up
            <br />
            <span className="text-success">secure access.</span>
          </h1>
          <p className="mt-5 text-base text-ink-secondary leading-relaxed">
            Choose a strong password to protect your account. You only need to do this once.
          </p>

          <ul className="mt-8 space-y-3">
            {requirements.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-ink-secondary">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-ink-muted">
          <Shield className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          Invite-only access
        </div>
      </motion.aside>

      {/* ── Form ── */}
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
            <h2 className="font-display text-2xl font-semibold text-ink-primary">Set your password</h2>
            <p className="mt-1.5 text-sm text-ink-muted">Create a password for your account.</p>
            {roleFromToken && (
              <span className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-success-pale border border-success/30 rounded-full text-xs font-medium text-success">
                <Shield className="w-3 h-3" aria-hidden="true" />
                Role: {roleFromToken}
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Input
                label="New password"
                type="password"
                name="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                icon={<Lock className="w-4 h-4" />}
                required
              />
              {password && (
                <div className="mt-2 flex items-center gap-2" aria-live="polite">
                  <div className="flex-1 flex gap-1" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={i}
                        className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
                          i <= strength ? strengthBar[strength] : 'bg-surface-4'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-xs font-medium ${strengthText[strength] || 'text-ink-muted'}`}>
                    {strengthLabels[strength]}
                  </span>
                </div>
              )}
            </div>

            <Input
              label="Confirm password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              icon={<Lock className="w-4 h-4" />}
              error={confirmPassword && password !== confirmPassword ? 'Passwords do not match' : undefined}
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
              Set password
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-muted">
            Already have a password?{' '}
            <a href="/login" className="text-brand hover:text-brand-light font-medium transition-colors">
              Sign in
            </a>
          </p>
        </motion.div>
      </main>
    </div>
  );
}
