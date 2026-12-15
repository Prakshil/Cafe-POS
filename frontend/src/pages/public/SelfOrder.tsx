import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { PageLoader } from '../../components/ui/Spinner';
import { PublicHeader } from '../../components/layout/PublicHeader';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { formatCurrency } from '../../lib/formatters';
import { displayImageUrl } from '../../lib/images';
import { useToastStore } from '../../store/useToastStore';
import {
  UtensilsCrossed,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Clock,
  Bell,
  User,
  Phone,
  MapPin,
  Banknote,
  Smartphone,
  ArrowLeft,
} from 'lucide-react';

type Category = { id: string; name: string; icon?: string | null };
type Product = { id: string; name: string; price: number; description?: string | null; imageUrl?: string | null; categoryId: string };
type AvailableTable = { id: string; number: number; seats: number; floorName: string };
type BootstrapResponse = {
  categories: Category[];
  products: Product[];
  availableTables: AvailableTable[];
  requestedTable: { id: string; number: number; occupied: boolean } | null;
  paymentConfig: { upiEnabled: boolean; upiId?: string | null; upiName?: string | null };
  demoPaymentsEnabled?: boolean;
};

type CartItem = { productId: string; name: string; unitPrice: number; quantity: number };
type CustomerStatus = 'TO_COOK' | 'PREPARING' | 'COMPLETED';

const statusMeta: Record<CustomerStatus, { label: string; description: string }> = {
  TO_COOK: { label: 'Order received', description: 'The kitchen has your order.' },
  PREPARING: { label: 'Being prepared', description: 'Your food is on the way.' },
  COMPLETED: { label: 'Ready to serve', description: 'Your order is ready at the counter.' },
};

const statusSteps: CustomerStatus[] = ['TO_COOK', 'PREPARING', 'COMPLETED'];

export default function SelfOrder() {
  const params = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const tableIdFromLink = params.tableId || query.get('tableId') || '';
  const trackingOrderId = params.orderId || '';
  const trackingTokenFromUrl = query.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [error, setError] = useState('');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [availableTables, setAvailableTables] = useState<AvailableTable[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [upiEnabled, setUpiEnabled] = useState(false);
  const [demoOnlineEnabled, setDemoOnlineEnabled] = useState(false);
  const [imgErrors, setImgErrors] = useState<Set<string>>(new Set());

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [tableId, setTableId] = useState('');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentOption, setPaymentOption] = useState<'PAY_AT_COUNTER' | 'PREPAID_UPI'>('PAY_AT_COUNTER');

  const [orderId, setOrderId] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [trackingToken, setTrackingToken] = useState('');
  const [customerStatus, setCustomerStatus] = useState<CustomerStatus>('TO_COOK');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(0);
  const [trackedTableNumber, setTrackedTableNumber] = useState<number | null>(null);
  const [trackedPaymentOption, setTrackedPaymentOption] = useState<'PAY_AT_COUNTER' | 'PREPAID_UPI' | null>(null);

  const selectedTable = availableTables.find((t) => t.id === tableId) || null;

  useEffect(() => {
    if (trackingOrderId && !trackingTokenFromUrl) {
      setError('Tracking link is missing a token. Please use the full link you received after placing the order.');
      return;
    }
    if (!trackingOrderId || !trackingTokenFromUrl) return;
    setOrderId(trackingOrderId);
    setTrackingToken(trackingTokenFromUrl);
    setTracking(true);
  }, [trackingOrderId, trackingTokenFromUrl]);

  const loadBootstrap = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<BootstrapResponse>('/self-order/bootstrap', {
        params: tableIdFromLink ? { tableId: tableIdFromLink } : undefined,
      });

      setCategories(data.categories);
      setProducts(data.products);
      setAvailableTables(data.availableTables);
      setSelectedCategory(null); // show all products by default
      setImgErrors(new Set());
      setUpiEnabled(Boolean(data.paymentConfig?.upiEnabled && data.paymentConfig?.upiId));
      setDemoOnlineEnabled(Boolean(data.demoPaymentsEnabled));

      if (data.requestedTable && !data.requestedTable.occupied) {
        setTableId(data.requestedTable.id);
      } else if (data.requestedTable?.occupied) {
        setTableId('');
      }
      setError((prev) => (prev.startsWith('Tracking link is missing') ? prev : ''));
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Unable to load self-order page'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableIdFromLink]);

  useEffect(() => {
    if (!tracking || !orderId || !trackingToken) return;

    const fetchStatus = async () => {
      try {
        const { data } = await api.get(`/self-order/orders/${orderId}/status`, {
          params: { token: trackingToken },
        });
        setCustomerStatus(data.customerStatus);
        setEstimatedMinutes(data.estimatedMinutes || 0);
        setTrackedTableNumber(data.table?.number ?? null);
        if (data.orderNumber) setOrderNumber(data.orderNumber);
        // Infer pay mode from server truth when available.
        if (data.payment?.method === 'UPI' || data.payment?.method === 'CARD') {
          setTrackedPaymentOption('PREPAID_UPI');
        } else if (data.payment === null) {
          setTrackedPaymentOption('PAY_AT_COUNTER');
        }
      } catch (e: unknown) {
        const msg = getErrorMessage(e, '');
        if (msg.toLowerCase().includes('token') || msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('unauthorized')) {
          setError(msg);
        }
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, [tracking, orderId, trackingToken]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory && p.categoryId !== selectedCategory) return false;
      if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [products, selectedCategory, search]);

  const total = useMemo(() => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0), [cart]);
  const itemCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) => (i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { productId: product.id, name: product.name, unitPrice: product.price, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) => prev
      .map((i) => (i.productId === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i))
      .filter((i) => i.quantity > 0));
  };

  const removeItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const placeOrder = async () => {
    setError('');
    if (!name.trim() || !phone.trim() || !tableId || cart.length === 0) {
      setError('Please add your name, phone, table and at least one item.');
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `self-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const { data } = await api.post('/self-order/orders', {
        name: name.trim(),
        phone: phone.trim(),
        tableId,
        paymentOption,
        items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
      }, {
        headers: { 'x-idempotency-key': idempotencyKey },
      });

      setOrderId(data.orderId);
      setOrderNumber(data.orderNumber);
      setTrackingToken(data.trackingToken);
      setEstimatedMinutes(data.estimatedMinutes || 0);
      setTrackedPaymentOption(paymentOption);

      if (paymentOption === 'PREPAID_UPI') {
        addToast('success', `Order ${data.orderNumber} placed. Continue to payment.`);
        navigate(`/self-order/payment/${data.orderId}?token=${encodeURIComponent(data.trackingToken)}`);
      } else {
        addToast('success', `Order ${data.orderNumber} placed successfully.`);
        setCustomerStatus('TO_COOK');
        setTracking(true);
        navigate(`/self-order/track/${data.orderId}?token=${encodeURIComponent(data.trackingToken)}`);
      }
    } catch (e: unknown) {
      const msg = getErrorMessage(e, 'Failed to place order');
      setError(msg);
      addToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const startNewOrder = () => {
    setCart([]);
    setTracking(false);
    setOrderId('');
    setOrderNumber('');
    setTrackingToken('');
    setCustomerStatus('TO_COOK');
    setEstimatedMinutes(0);
    setTrackedTableNumber(null);
    setTrackedPaymentOption(null);
    setError('');
    navigate('/self-order');
    loadBootstrap();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) return <PageLoader />;

  if (tracking) {
    const activeIndex = statusSteps.indexOf(customerStatus);
    const meta = statusMeta[customerStatus];
    const isReady = customerStatus === 'COMPLETED';

    return (
      <div className="min-h-screen bg-surface-0 text-ink-primary">
        <PublicHeader tableNumber={selectedTable?.number ?? trackedTableNumber} />

        <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
          <div className="overflow-hidden rounded-2xl border border-edge bg-surface-1 shadow-soft-lg">
            <div className="flex flex-col items-center px-6 py-8 text-center">
              <span className={`grid h-16 w-16 place-items-center rounded-full ${isReady ? 'bg-success-pale text-success' : 'bg-brand-pale text-brand'}`}>
                {isReady ? <CheckCircle2 className="h-8 w-8" aria-hidden="true" /> : <Clock className="h-8 w-8 animate-pulse-soft" aria-hidden="true" />}
              </span>
              <h1 className="mt-4 font-display text-2xl font-semibold text-ink-primary">
                {isReady ? 'Order ready to serve' : 'Order confirmed'}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">{meta.description}</p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2" aria-live="polite">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
                  Order <span className="font-mono text-ink-primary">#{orderNumber || '—'}</span>
                </span>
                {(selectedTable || trackedTableNumber) && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
                    <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Table {selectedTable?.number ?? trackedTableNumber}
                  </span>
                )}
                <Badge variant={isReady ? 'success' : customerStatus === 'PREPARING' ? 'warning' : 'info'} dot>
                  {meta.label}
                </Badge>
              </div>
            </div>

            {/* Progress */}
            <div className="border-t border-edge px-6 py-6">
              <ol className="flex items-start justify-between gap-2" aria-label="Order progress">
                {statusSteps.map((step, i) => {
                  const done = i < activeIndex || isReady;
                  const current = i === activeIndex && !isReady;
                  return (
                    <li key={step} className="flex flex-1 flex-col items-center text-center">
                      <span
                        className={`grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold ${
                          done
                            ? 'border-success bg-success-strong text-white'
                            : current
                              ? 'border-brand bg-brand-pale text-brand'
                              : 'border-edge bg-surface-2 text-ink-disabled'
                        }`}
                        aria-hidden="true"
                      >
                        {done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                      </span>
                      <span className={`mt-2 text-2xs font-medium leading-tight ${done || current ? 'text-ink-secondary' : 'text-ink-disabled'}`}>
                        {statusMeta[step].label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-edge bg-surface-2 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-sm text-ink-secondary">
                  <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
                  Estimated time
                </span>
                <span className="text-sm font-semibold text-ink-primary">
                  {isReady ? 'Ready' : estimatedMinutes > 0 ? `${estimatedMinutes} min` : 'A few minutes'}
                </span>
              </div>

              {(trackedPaymentOption ?? paymentOption) === 'PAY_AT_COUNTER' && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-pale px-4 py-3 text-xs text-warning">
                  <Banknote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>Please pay at the counter. Show your order number when you do.</p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-edge bg-surface-2/40 px-6 py-4 sm:flex-row">
              <Button variant="outline" className="flex-1" onClick={startNewOrder} icon={<Plus className="h-4 w-4" />}>
                Order something else
              </Button>
              <Button className="flex-1" onClick={() => window.location.reload()} icon={<Bell className="h-4 w-4" />}>
                Refresh status
              </Button>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-danger/20 bg-danger-pale px-4 py-3 text-sm text-danger" role="alert">
              {error}
            </div>
          )}

          <p className="mt-5 text-center text-xs text-ink-muted">
            Keep this page open — the status updates automatically as the kitchen works.
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-0 text-ink-primary">
      <PublicHeader tableNumber={selectedTable?.number ?? null} />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-5">
          <p className="text-xs font-medium text-brand">Self ordering</p>
          <h1 className="mt-1 font-display text-xl font-semibold text-ink-primary sm:text-2xl">
            What would you like today?
          </h1>
          <p className="mt-1 text-sm text-ink-muted">Browse the menu, add items, and we'll bring it to your table.</p>
        </div>

        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-pale p-3 text-sm text-danger">
            <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-5">
            {/* Customer details */}
            <section aria-labelledby="details-heading" className="rounded-xl border border-edge bg-surface-1 p-5 shadow-soft">
              <div className="mb-4 flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface-3 text-ink-secondary">
                  <User className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="details-heading" className="text-sm font-semibold text-ink-primary">Your details</h2>
                  <p className="text-xs text-ink-muted">So we know where to bring your order.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  icon={<User className="h-4 w-4" />}
                  required
                />
                <Input
                  label="Phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit phone"
                  icon={<Phone className="h-4 w-4" />}
                  required
                />
              </div>

              <div className="mt-4">
                <label htmlFor="table-select" className="mb-1.5 block text-sm font-medium text-ink-secondary">
                  Table
                </label>
                <select
                  id="table-select"
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-edge bg-surface-2 px-3.5 py-2.5 text-sm text-ink-primary transition-colors hover:border-surface-4 focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none"
                  required
                >
                  <option value="">Select your table</option>
                  {availableTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      Table {t.number} · {t.floorName} · {t.seats} seats
                    </option>
                  ))}
                </select>
              </div>

              <fieldset className="mt-4">
                <legend className="mb-2 block text-sm font-medium text-ink-secondary">Payment</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="relative flex cursor-pointer items-center gap-3 rounded-lg border border-edge bg-surface-2 px-3.5 py-3 transition-colors hover:border-surface-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 has-[:checked]:border-brand has-[:checked]:bg-brand-pale">
                    <input
                      type="radio"
                      name="payment-option"
                      value="PAY_AT_COUNTER"
                      checked={paymentOption === 'PAY_AT_COUNTER'}
                      onChange={() => setPaymentOption('PAY_AT_COUNTER')}
                      className="sr-only"
                    />
                    <Banknote className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink-primary">Pay at counter</span>
                      <span className="block text-xs text-ink-muted">Settle after your meal</span>
                    </span>
                  </label>

                  {(upiEnabled || demoOnlineEnabled) && (
                    <label className="relative flex cursor-pointer items-center gap-3 rounded-lg border border-edge bg-surface-2 px-3.5 py-3 transition-colors hover:border-surface-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 has-[:checked]:border-brand has-[:checked]:bg-brand-pale">
                      <input
                        type="radio"
                        name="payment-option"
                        value="PREPAID_UPI"
                        checked={paymentOption === 'PREPAID_UPI'}
                        onChange={() => setPaymentOption('PREPAID_UPI')}
                        className="sr-only"
                      />
                      <Smartphone className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink-primary">{upiEnabled ? 'Pay now — UPI' : 'Pay now (demo online)'}</span>
                        <span className="block text-xs text-ink-muted">{upiEnabled ? 'Confirm instantly online' : 'Demo UPI/card payment flow (no real charge)'}</span>
                      </span>
                    </label>
                  )}
                </div>
              </fieldset>
            </section>

            {/* Menu */}
            <section aria-labelledby="menu-heading" className="rounded-xl border border-edge bg-surface-1 p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 id="menu-heading" className="text-sm font-semibold text-ink-primary">Menu</h2>
                  <p className="text-xs text-ink-muted">{filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}</p>
                </div>
              </div>

              <Input
                type="search"
                aria-label="Search the menu"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search the menu…"
                icon={<Search className="h-4 w-4" />}
              />

              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-none" role="group" aria-label="Menu categories">
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  aria-pressed={selectedCategory === null}
                  className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors ${
                    selectedCategory === null
                      ? 'bg-brand text-brand-fg'
                      : 'border border-edge bg-surface-2 text-ink-secondary hover:text-ink-primary hover:border-surface-4'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    aria-pressed={selectedCategory === cat.id}
                    className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors ${
                      selectedCategory === cat.id
                        ? 'bg-brand text-brand-fg'
                        : 'border border-edge bg-surface-2 text-ink-secondary hover:text-ink-primary hover:border-surface-4'
                    }`}
                  >
                    {cat.icon ? <span aria-hidden="true">{cat.icon} </span> : null}
                    {cat.name}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {filteredProducts.map((p) => {
                  const showImage = p.imageUrl && !imgErrors.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addToCart(p)}
                      className="group overflow-hidden rounded-xl border border-edge bg-surface-2 text-left shadow-soft transition-colors hover:border-surface-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-surface-3">
                        {showImage ? (
                          <img
                            src={displayImageUrl(p.imageUrl)!}
                            alt={p.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            onError={() => setImgErrors((prev) => new Set(prev).add(p.id))}
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center dot-grid text-ink-disabled" role="img" aria-label={`${p.name} — image unavailable`}>
                            <UtensilsCrossed className="h-9 w-9" aria-hidden="true" />
                          </div>
                        )}
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-surface-0/85 px-2.5 py-1 text-2xs font-medium text-ink-secondary backdrop-blur-sm">
                          <Plus className="h-3 w-3 text-brand" aria-hidden="true" />
                          Add
                        </span>
                      </div>

                      <div className="p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="line-clamp-2 text-sm font-semibold leading-tight text-ink-primary">{p.name}</h3>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-brand">{formatCurrency(p.price)}</span>
                        </div>
                        <p className="mt-1 text-2xs font-medium uppercase tracking-wide text-brand">
                          {categories.find((c) => c.id === p.categoryId)?.name || 'Menu'}
                        </p>
                        <p className="mt-1 line-clamp-2 min-h-[2.25em] text-xs leading-relaxed text-ink-muted">
                          {p.description || 'Freshly prepared in our kitchen.'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredProducts.length === 0 && (
                <div className="mt-4 rounded-xl border border-dashed border-edge bg-surface-2/50 px-6 py-12 text-center">
                  <UtensilsCrossed className="mx-auto mb-3 h-8 w-8 text-ink-disabled" aria-hidden="true" />
                  <p className="text-sm text-ink-muted">No dishes match your search.</p>
                  <button
                    type="button"
                    onClick={() => { setSearch(''); setSelectedCategory(null); }}
                    className="mt-2 text-xs font-medium text-brand hover:underline"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Cart */}
          <aside className="h-fit lg:sticky lg:top-24">
            <section aria-labelledby="cart-heading" className="overflow-hidden rounded-xl border border-edge bg-surface-1 shadow-soft">
              <div className="flex items-center gap-2.5 border-b border-edge px-5 py-4">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-pale text-brand">
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 id="cart-heading" className="text-sm font-semibold text-ink-primary">Your order</h2>
                {itemCount > 0 && (
                  <span className="ml-auto rounded-full bg-brand px-2 py-0.5 text-2xs font-semibold tabular-nums text-brand-fg">
                    {itemCount}
                  </span>
                )}
              </div>

              <div className="p-5">
                {cart.length === 0 ? (
                  <div className="py-8 text-center">
                    <ShoppingCart className="mx-auto mb-3 h-8 w-8 text-ink-disabled" aria-hidden="true" />
                    <p className="text-sm font-medium text-ink-secondary">Your cart is empty</p>
                    <p className="mt-1 text-xs text-ink-muted">Tap any dish to add it to your order.</p>
                  </div>
                ) : (
                  <ul className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <li key={item.productId} className="flex items-start justify-between gap-3 border-b border-edge pb-3 last:border-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink-primary">{item.name}</p>
                          <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                            {formatCurrency(item.unitPrice)} · {formatCurrency(item.unitPrice * item.quantity)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQty(item.productId, -1)}
                            aria-label={`Remove one ${item.name}`}
                            className="grid h-9 w-9 place-items-center rounded-md border border-edge bg-surface-2 text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-6 text-center text-sm font-semibold tabular-nums text-ink-primary" aria-label={`${item.quantity} ${item.name}`}>
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.productId, 1)}
                            aria-label={`Add one ${item.name}`}
                            className="grid h-9 w-9 place-items-center rounded-md border border-edge bg-surface-2 text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.productId)}
                            aria-label={`Remove ${item.name} from order`}
                            className="ml-0.5 grid h-9 w-9 place-items-center rounded-md text-ink-muted transition-colors hover:bg-danger-pale hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 flex items-center justify-between border-t border-edge pt-4">
                  <span className="text-sm text-ink-secondary">Total</span>
                  <span className="font-display text-xl font-semibold tabular-nums text-ink-primary">{formatCurrency(total)}</span>
                </div>
                <p className="mt-1 text-2xs text-ink-muted">Final amount is confirmed at billing.</p>

                <Button className="mt-4 w-full" size="lg" onClick={placeOrder} loading={submitting} disabled={cart.length === 0}>
                  {paymentOption === 'PREPAID_UPI' ? 'Continue to payment' : 'Place order'}
                </Button>

                {paymentOption === 'PREPAID_UPI' ? (
                  <p className="mt-2 flex items-center justify-center gap-1.5 text-2xs text-ink-muted">
                    <Smartphone className="h-3 w-3" aria-hidden="true" /> You'll pay via UPI on the next step.
                  </p>
                ) : (
                  <p className="mt-2 flex items-center justify-center gap-1.5 text-2xs text-ink-muted">
                    <Banknote className="h-3 w-3" aria-hidden="true" /> Pay at the counter after your meal.
                  </p>
                )}
              </div>
            </section>

            <button
              type="button"
              onClick={() => { setSearch(''); setSelectedCategory(null); }}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-ink-muted transition-colors hover:text-ink-secondary"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Browse all dishes
            </button>
          </aside>
        </div>
      </main>
    </div>
  );
}

