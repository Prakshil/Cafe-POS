import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../store/useToastStore';
import { formatCurrency, formatDuration } from '../../lib/formatters';
import { CheckCircle, Banknote, CreditCard, Smartphone, Clock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { useSSE } from '../../hooks/useSSE';
import type { Order, Payment } from '../../types';
import BillModal from '../../components/shared/BillModal';

const methodStyle: Record<string, { text: string; badge: 'success' | 'info' | 'pink'; ring: string }> = {
  CASH: { text: 'text-success', badge: 'success', ring: 'border-success/50' },
  CARD: { text: 'text-info', badge: 'info', ring: 'border-info/50' },
  UPI: { text: 'text-brand', badge: 'pink', ring: 'border-brand/50' },
};

export default function CashierPending() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [selected, setSelected] = useState<Payment | null>(null);
  const [amountTendered, setAmountTendered] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [activeBillOrder, setActiveBillOrder] = useState<Order | null>(null);
  const loadErrorShown = useRef(false);
  const addToast = useToastStore((s) => s.addToast);

  const fetchPayments = useCallback(async () => {
    try {
      const { data } = await api.get<Payment[]>('/payments/pending');
      setPayments(data);
      loadErrorShown.current = false;
    } catch (err: unknown) {
      if (!loadErrorShown.current) {
        loadErrorShown.current = true;
        addToast('error', getErrorMessage(err, 'Failed to load pending payments'));
      }
    } finally { setLoading(false); }
  }, [addToast]);

  useSSE({ onOrderStatusUpdated: fetchPayments, onPaymentConfirmed: fetchPayments });
  useEffect(() => { void fetchPayments(); }, [fetchPayments]);

  const handleConfirm = async () => {
    if (!selected) return; setConfirming(true);
    try {
      const body: { amountTendered?: number } = {};
      if (selected.method === 'CASH') body.amountTendered = parseFloat(amountTendered);
      await api.patch(`/payments/${selected.id}/confirm`, body);
      addToast('success', `Payment confirmed — ${selected.order?.orderNumber}`);
      setSelected(null); setAmountTendered(''); fetchPayments();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
    finally { setConfirming(false); }
  };

  if (loading) return <PageLoader />;

  const methodIcon = (m: string) => {
    const map: Record<string, LucideIcon> = { CASH: Banknote, CARD: CreditCard, UPI: Smartphone };
    const Icon = map[m] || CreditCard;
    return <Icon className="w-4 h-4" aria-hidden="true" />;
  };

  return (
    <div className="flex flex-col xl:flex-row gap-5">
      {/* Left: pending list */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-6">
          <Clock className="w-5 h-5 text-warning" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-ink-primary">Pending payments</h1>
          {payments.length > 0 && (
            <span className="text-xs font-medium px-2 py-0.5 bg-warning-pale border border-warning/30 rounded-full text-warning">
              {payments.length} pending
            </span>
          )}
        </div>

        {payments.length === 0 ? (
          <div className="p-14 text-center bg-surface-2 border border-edge rounded-xl">
            <CheckCircle className="w-10 h-10 text-success mx-auto mb-4" aria-hidden="true" />
            <p className="text-sm text-ink-muted">All cleared. No pending payments.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {payments.map((payment) => {
              const isSelected = selected?.id === payment.id;
              const isPaid = payment.status === 'PAID';
              const style = methodStyle[payment.method] || { text: 'text-ink-secondary', badge: 'neutral' as const, ring: 'border-edge' };

              return (
                <motion.div key={payment.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <div
                    className={`bg-surface-2 border rounded-xl p-4 transition-colors ${
                      isPaid ? 'opacity-60' : 'cursor-pointer hover:border-surface-4'
                    } ${isSelected ? style.ring : 'border-edge'} ${isSelected ? 'shadow-soft-lg' : 'shadow-soft'}`}
                    onClick={() => { if (!isPaid) { setSelected(payment); setAmountTendered(''); } }}
                    role={!isPaid ? 'button' : undefined}
                    tabIndex={!isPaid ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (!isPaid && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setSelected(payment);
                        setAmountTendered('');
                      }
                    }}
                  >
                    <div className="flex items-center justify-between mb-2 gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={style.text}>{methodIcon(payment.method)}</span>
                        <Badge variant={style.badge}>{payment.method}</Badge>
                        <Badge variant={payment.status === 'PAID' ? 'success' : 'warning'} dot>
                          {payment.status}
                        </Badge>
                        {payment.method === 'UPI' && <Badge variant="info">Online</Badge>}
                      </div>
                      <p className={`text-base font-semibold tabular-nums ${style.text}`}>
                        {formatCurrency(payment.amount)}
                      </p>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium font-mono text-ink-primary truncate">#{payment.order?.orderNumber}</p>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Table {payment.order?.table?.number} · Waiter: {payment.order?.waiter?.name}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs text-ink-muted">{formatDuration(payment.createdAt)} ago</p>
                        {isPaid && payment.confirmedBy && (
                          <p className="text-xs font-medium text-success mt-0.5 flex items-center gap-1 justify-end">
                            <CheckCircle className="w-3 h-3" aria-hidden="true" /> {payment.confirmedBy.name}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: confirm panel */}
      {selected && (
        <motion.aside initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="w-full xl:w-80 shrink-0">
          <div className="bg-surface-2 border border-edge rounded-xl p-6 xl:sticky xl:top-24 shadow-soft">
            <h2 className="text-base font-semibold text-ink-primary mb-5">Confirm payment</h2>

            <div className="space-y-3 mb-5">
              <div className="flex justify-between items-center">
                <span className="text-sm text-ink-muted">Order</span>
                <span className="text-sm font-mono font-medium text-ink-primary">{selected.order?.orderNumber}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-ink-muted">Method</span>
                <Badge variant={selected.method === 'CASH' ? 'success' : 'info'}>{selected.method}</Badge>
              </div>
              <div className="flex justify-between items-center pt-3 border-t border-edge">
                <span className="text-sm text-ink-muted">Amount due</span>
                <span className="text-lg font-semibold text-ink-primary tabular-nums">{formatCurrency(selected.amount)}</span>
              </div>
            </div>

            {selected.method === 'CASH' && (
              <div className="space-y-3 mb-5 pt-4 border-t border-edge">
                <Input
                  label="Amount tendered (₹)"
                  type="number"
                  inputMode="decimal"
                  placeholder="500"
                  value={amountTendered}
                  onChange={(e) => setAmountTendered(e.target.value)}
                />
                {amountTendered && parseFloat(amountTendered) >= selected.amount && (
                  <div className="px-3.5 py-2.5 bg-success-pale border border-success/30 rounded-lg">
                    <p className="text-sm font-medium text-success">
                      Change: {formatCurrency(parseFloat(amountTendered) - selected.amount)}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-3">
              <Button className="flex-1 border border-edge" variant="ghost" size="sm" onClick={() => setActiveBillOrder(selected.order ?? null)}>
                View bill
              </Button>
              <Button
                className="flex-1"
                size="sm"
                loading={confirming}
                onClick={handleConfirm}
                disabled={selected.method === 'CASH' && (!amountTendered || parseFloat(amountTendered) < selected.amount)}
                icon={<CheckCircle className="w-3.5 h-3.5" />}
              >
                Confirm
              </Button>
            </div>
          </div>
        </motion.aside>
      )}

      <BillModal order={activeBillOrder} onClose={() => setActiveBillOrder(null)} />
    </div>
  );
}
