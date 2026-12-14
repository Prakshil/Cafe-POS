import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { PageLoader } from '../../components/ui/Spinner';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { formatCurrency } from '../../lib/formatters';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import {
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Receipt,
  MapPin,
  ArrowRight,
  AlertTriangle,
  User,
  Smartphone,
} from 'lucide-react';

type PaymentIntent = {
  orderId: string;
  orderNumber: string;
  table: { id: string; number: number } | null;
  totalAmount: number;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  isPaid: boolean;
  paymentMethod: 'UPI' | 'CASH' | 'CARD';
  paymentLabel: string;
};

const methodMeta: Record<PaymentIntent['paymentMethod'], { label: string; icon: typeof CreditCard }> = {
  UPI: { label: 'UPI', icon: Smartphone },
  CARD: { label: 'Card', icon: CreditCard },
  CASH: { label: 'Cash', icon: Receipt },
};

export default function DummyPayment() {
  const { orderId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [payerName, setPayerName] = useState('');
  const [upiId, setUpiId] = useState('');

  const loadIntent = useCallback(async () => {
    if (!orderId || !token) {
      setError('Missing payment token');
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get<PaymentIntent>(`/self-order/orders/${orderId}/payment-intent`, {
        params: { token },
      });
      setIntent(data);
      setError('');
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Unable to load payment details'));
    } finally {
      setLoading(false);
    }
  }, [orderId, token]);

  useEffect(() => {
    loadIntent();
  }, [loadIntent]);

  const canPay = useMemo(() => !!intent && !intent.isPaid && !processing, [intent, processing]);

  const handlePayNow = async () => {
    if (!intent || !canPay) return;
    setProcessing(true);
    setError('');

    try {
      // Simulate real payment processing
      await new Promise((resolve) => setTimeout(resolve, 2500));

      await api.post(`/self-order/orders/${orderId}/pay`, {
        token,
        payerName,
        upiId,
      });

      await loadIntent();
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Payment failed'));
    } finally {
      setProcessing(false);
    }
  };

  const goToTracking = () => {
    navigate(`/self-order/track/${orderId}?token=${encodeURIComponent(token)}`);
  };

  if (loading) return <PageLoader />;

  if (!intent) {
    return (
      <div className="min-h-screen bg-surface-0 text-ink-primary">
        <PublicHeader />
        <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
          <div className="rounded-2xl border border-edge bg-surface-1 p-6 text-center shadow-soft">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-danger-pale text-danger">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-lg font-semibold text-ink-primary">Payment unavailable</h1>
            <p role="alert" className="mt-1 text-sm text-ink-muted">
              {error || 'Unable to load payment intent'}
            </p>
          </div>
        </main>
      </div>
    );
  }

  const MethodIcon = methodMeta[intent.paymentMethod]?.icon ?? CreditCard;

  return (
    <div className="min-h-screen bg-surface-0 text-ink-primary">
      <PublicHeader tableNumber={intent.table?.number ?? null} />

      <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
        <div className="mb-5">
          <p className="text-xs font-medium text-brand">Secure checkout</p>
          <h1 className="mt-1 font-display text-xl font-semibold text-ink-primary sm:text-2xl">
            {intent.isPaid ? 'Payment complete' : 'Complete your payment'}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {intent.isPaid ? 'Your order is confirmed and with the kitchen.' : 'Pay online to confirm your order instantly.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-pale p-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-edge bg-surface-1 shadow-soft-lg">
          {/* Amount summary */}
          <div className="border-b border-edge px-6 py-6 text-center">
            <p className="text-xs font-medium text-ink-muted">Amount due</p>
            <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-ink-primary">
              {formatCurrency(intent.totalAmount)}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
                <Receipt className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                Order <span className="font-mono text-ink-primary">#{intent.orderNumber}</span>
              </span>
              {intent.table && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
                  <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Table {intent.table.number}
                </span>
              )}
              <Badge variant={intent.isPaid ? 'success' : 'warning'} dot>
                {intent.isPaid ? 'Paid' : 'Awaiting payment'}
              </Badge>
            </div>
          </div>

          {/* Summary rows */}
          <dl className="space-y-2.5 border-b border-edge px-6 py-5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Payment method</dt>
              <dd className="inline-flex items-center gap-1.5 font-medium text-ink-primary">
                <MethodIcon className="h-4 w-4 text-brand" aria-hidden="true" />
                {intent.paymentLabel || methodMeta[intent.paymentMethod]?.label || 'Online'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Order type</dt>
              <dd className="font-medium text-ink-primary">Prepaid · self order</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Status</dt>
              <dd className="font-medium text-ink-primary">{intent.paymentStatus}</dd>
            </div>
          </dl>

          {intent.isPaid ? (
            <div className="px-6 py-6">
              <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success-pale p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-strong text-white">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-success">Payment successful</p>
                  <p className="text-xs text-success/90">Your order has been sent to the kitchen.</p>
                </div>
              </div>
              <Button className="mt-4 w-full" size="lg" onClick={goToTracking} icon={<ArrowRight className="h-4 w-4" />}>
                Track your order
              </Button>
            </div>
          ) : (
            <div className="px-6 py-6">
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-pale p-3 text-xs text-warning">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>Demo payment mode — no real money will be charged.</p>
              </div>

              <div className="space-y-3">
                <Input
                  label="Payer name (optional)"
                  autoComplete="name"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Customer name"
                  icon={<User className="h-4 w-4" />}
                />
                <Input
                  label="UPI ID (optional)"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="name@upi"
                  icon={<Smartphone className="h-4 w-4" />}
                />
              </div>

              <Button
                className="mt-4 w-full"
                size="lg"
                onClick={handlePayNow}
                disabled={!canPay}
                loading={processing}
                icon={<CreditCard className="h-4 w-4" />}
              >
                {processing ? 'Processing…' : `Pay ${formatCurrency(intent.totalAmount)}`}
              </Button>
              <p className="mt-2 flex items-center justify-center gap-1.5 text-2xs text-ink-muted">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Encrypted demo checkout · {intent.paymentLabel || methodMeta[intent.paymentMethod]?.label || 'Online'}
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
