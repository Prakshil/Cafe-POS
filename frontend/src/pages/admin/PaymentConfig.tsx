import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../store/useToastStore';
import { Banknote, CreditCard, Smartphone, Save, Check, RefreshCw } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { PaymentConfig as PaymentConfigType } from '../../types';

const methodConfig = [
  {
    key: 'cashEnabled' as keyof PaymentConfigType,
    icon: <Banknote className="w-5 h-5" aria-hidden="true" />,
    label: 'Cash',
    desc: 'Accept cash payments with exact change calculation.',
    chip: 'bg-success-pale text-success',
    ring: 'border-success/40',
    toggle: 'bg-success',
    text: 'text-success',
  },
  {
    key: 'cardEnabled' as keyof PaymentConfigType,
    icon: <CreditCard className="w-5 h-5" aria-hidden="true" />,
    label: 'Card / POS',
    desc: 'Accept debit and credit card payments via terminal.',
    chip: 'bg-info-pale text-info',
    ring: 'border-info/40',
    toggle: 'bg-info',
    text: 'text-info',
  },
  {
    key: 'upiEnabled' as keyof PaymentConfigType,
    icon: <Smartphone className="w-5 h-5" aria-hidden="true" />,
    label: 'UPI',
    desc: 'Accept UPI payments with a scannable QR code.',
    chip: 'bg-brand-pale text-brand',
    ring: 'border-brand/40',
    toggle: 'bg-brand',
    text: 'text-brand',
  },
];

export default function PaymentConfig() {
  const [config, setConfig] = useState<PaymentConfigType | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  const loadConfig = useCallback(async () => {
    // Defer state updates out of the effect body.
    await Promise.resolve();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<PaymentConfigType>('/payment-config');
      setConfig(data);
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to load payment config');
      setError(msg);
      addToast('error', msg);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => { void loadConfig(); }, [loadConfig]);

  const handleSave = async () => {
    if (!config) return; setSaving(true);
    try {
      const { data } = await api.patch('/payment-config', config);
      setConfig(data);
      addToast('success', 'Payment config saved');
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to save'));
    } finally { setSaving(false); }
  };

  if (loading && !config) return <PageLoader />;
  if (!config) {
    return (
      <div className="rounded-xl border border-edge bg-surface-1 p-10 text-center shadow-soft">
        <p className="text-sm text-ink-muted">{error || 'Payment configuration is unavailable.'}</p>
        <button type="button" onClick={loadConfig} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:opacity-90">
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Payment methods</h1>
          <p className="text-sm text-ink-muted mt-0.5">Configure accepted payment modes for your staff.</p>
        </div>
        <Button icon={<Save className="w-4 h-4" />} loading={saving} onClick={handleSave} className="w-fit">
          Save changes
        </Button>
      </div>

      {error && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-danger/20 bg-danger-pale px-4 py-3 text-sm text-danger">
          <span>{error}</span>
          <button type="button" onClick={loadConfig} className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 px-3 py-1.5 text-xs font-medium">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {methodConfig.map(({ key, icon, label, desc, chip, ring, toggle, text }) => {
          const enabled = !!config[key];
          return (
            <section
              key={key}
              className={`bg-surface-1 border rounded-xl p-5 shadow-soft transition-colors ${enabled ? ring : 'border-edge'}`}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-lg grid place-items-center shrink-0 ${enabled ? chip : 'bg-surface-3 text-ink-disabled'}`}>
                    {icon}
                  </div>
                  <h2 className="text-sm font-semibold text-ink-primary truncate">{label}</h2>
                </div>

                {/* Toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${label} payments`}
                  onClick={() => setConfig({ ...config, [key]: !enabled })}
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${enabled ? toggle : 'bg-surface-4'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm grid place-items-center transition-transform ${enabled ? 'translate-x-5' : ''}`}>
                    {enabled && <Check className="w-3 h-3 text-surface-0" aria-hidden="true" />}
                  </span>
                </button>
              </div>

              <p className="text-sm text-ink-muted leading-relaxed mb-4">{desc}</p>

              {/* UPI fields */}
              {key === 'upiEnabled' && enabled && (
                <div className="space-y-3 pt-4 border-t border-edge">
                  <Input
                    label="UPI ID"
                    placeholder="cafe@upi"
                    value={config.upiId || ''}
                    onChange={(e) => setConfig({ ...config, upiId: e.target.value })}
                  />
                  <Input
                    label="Display name"
                    placeholder="Indus Cafe"
                    value={config.upiName || ''}
                    onChange={(e) => setConfig({ ...config, upiName: e.target.value })}
                  />
                </div>
              )}

              {/* Status */}
              <div className={`flex items-center gap-2 mt-4 ${enabled ? text : 'text-ink-muted'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${enabled ? toggle : 'bg-ink-disabled'}`} aria-hidden="true" />
                <span className="text-xs font-medium">{enabled ? 'Enabled' : 'Disabled'}</span>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
