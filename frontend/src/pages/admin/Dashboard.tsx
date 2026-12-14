import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Badge } from '../../components/ui/Badge';
import { PageLoader } from '../../components/ui/Spinner';
import { IndianRupee, ShoppingBag, UtensilsCrossed, Zap, TrendingUp, ReceiptText } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatCurrency, formatTime } from '../../lib/formatters';
import { getErrorMessage } from '../../lib/errors';
import { useToastStore } from '../../store/useToastStore';
import api from '../../lib/api';
import type { DashboardData } from '../../types';
import { useBranchStore } from '../../store/useBranchStore';
import { chart, axisTick, tooltipStyle } from '../../lib/chartTheme';

interface StatCard {
  icon: ReactNode;
  label: string;
  value: string;
  /** Tailwind classes for the icon chip + value colour. */
  chip: string;
  valueClass: string;
}

const statusVariant = (status: string): 'success' | 'danger' | 'warning' | 'neutral' => {
  if (status === 'PAID') return 'success';
  if (status === 'CANCELLED') return 'danger';
  if (status === 'PAYMENT_PENDING') return 'warning';
  return 'neutral';
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!selectedBranchId) return;
    let active = true;

    const load = async () => {
      // Defer state updates out of the effect body.
      await Promise.resolve();
      setLoadFailed(false);
      setLoading(true);
      try {
        const { data } = await api.get<DashboardData>(`/reports/dashboard?branchId=${selectedBranchId}`);
        if (active) setData(data);
      } catch (err: unknown) {
        if (!active) return;
        setLoadFailed(true);
        addToast('error', getErrorMessage(err, 'Failed to load dashboard data'));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [selectedBranchId, addToast]);

  if (!selectedBranchId) return null;
  if (loading) return <PageLoader />;
  if (!data || loadFailed) {
    return (
      <div className="rounded-xl border border-edge bg-surface-1 p-10 text-center shadow-soft">
        <p className="text-sm text-ink-muted">Failed to load dashboard data.</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setLoadFailed(false);
            api.get(`/reports/dashboard?branchId=${selectedBranchId}`)
              .then(({ data }) => { setData(data); setLoading(false); })
              .catch((err: unknown) => {
                addToast('error', getErrorMessage(err, 'Failed to load dashboard data'));
                setLoadFailed(true);
                setLoading(false);
              });
          }}
          className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  const statCards: StatCard[] = [
    {
      icon: <IndianRupee className="w-5 h-5" aria-hidden="true" />,
      label: "Today's revenue",
      value: formatCurrency(data.todayRevenue),
      chip: 'bg-brand-pale text-brand',
      valueClass: 'text-brand',
    },
    {
      icon: <ShoppingBag className="w-5 h-5" aria-hidden="true" />,
      label: 'Total orders',
      value: String(data.todayOrders),
      chip: 'bg-info-pale text-info',
      valueClass: 'text-ink-primary',
    },
    {
      icon: <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />,
      label: 'Active tables',
      value: String(data.activeTables),
      chip: 'bg-warning-pale text-warning',
      valueClass: 'text-ink-primary',
    },
    {
      icon: <Zap className="w-5 h-5" aria-hidden="true" />,
      label: 'Session',
      value: data.activeSession ? 'Active' : 'Closed',
      chip: data.activeSession ? 'bg-success-pale text-success' : 'bg-surface-3 text-ink-muted',
      valueClass: data.activeSession ? 'text-success' : 'text-ink-muted',
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Dashboard</h1>
          <p className="text-sm text-ink-muted mt-0.5">Today's performance overview.</p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-surface-1 border border-edge rounded-lg w-fit">
          <TrendingUp className="w-3.5 h-3.5 text-success" aria-hidden="true" />
          <span className="text-xs font-medium text-ink-secondary">Live data</span>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        {statCards.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="bg-surface-1 border border-edge rounded-xl p-5 shadow-soft"
          >
            <div className={`w-10 h-10 rounded-lg grid place-items-center mb-4 ${s.chip}`}>
              {s.icon}
            </div>
            <p className={`text-2xl font-semibold tabular-nums tracking-tight ${s.valueClass}`}>
              {s.value}
            </p>
            <p className="text-xs text-ink-muted mt-1">{s.label}</p>
          </motion.div>
        ))}
      </div>

      {/* Revenue chart */}
      <section className="bg-surface-1 border border-edge rounded-xl p-5 sm:p-6 mb-5 shadow-soft">
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 className="font-display text-base font-semibold text-ink-primary">Revenue · last 7 days</h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand px-2.5 py-1 bg-brand-pale rounded-full">
            <IndianRupee className="w-3 h-3" aria-hidden="true" />
            Revenue
          </span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data.revenueChart} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={chart.brand} stopOpacity={0.28} />
                <stop offset="95%" stopColor={chart.brand} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 6" stroke={chart.grid} vertical={false} />
            <XAxis
              dataKey="date"
              stroke={chart.grid}
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={(v) => new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
              dy={6}
            />
            <YAxis
              stroke={chart.grid}
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={(v) => `₹${v}`}
              dx={-4}
              width={56}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: chart.grid }}
              formatter={(v: number) => [formatCurrency(v), 'Revenue']}
              labelFormatter={(l) => new Date(l).toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short' })}
            />
            <Area type="monotone" dataKey="revenue" stroke={chart.brand} fill="url(#revenueGrad)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </section>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent orders */}
        <section className="bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="px-5 py-4 border-b border-edge">
            <h2 className="font-display text-base font-semibold text-ink-primary">Recent orders</h2>
          </div>
          <div className="divide-y divide-edge">
            {data.recentOrders.slice(0, 8).map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2 transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-mono font-medium text-ink-primary truncate">{order.orderNumber}</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Table {order.table?.number ?? '—'} · {formatTime(order.createdAt)}
                  </p>
                </div>
                <Badge variant={statusVariant(order.status)} dot>{order.status}</Badge>
              </div>
            ))}
            {data.recentOrders.length === 0 && (
              <div className="py-12 text-center">
                <ReceiptText className="w-8 h-8 text-ink-disabled mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm text-ink-muted">No orders yet today.</p>
              </div>
            )}
          </div>
        </section>

        {/* Top products */}
        <section className="bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="px-5 py-4 border-b border-edge">
            <h2 className="font-display text-base font-semibold text-ink-primary">Top products</h2>
          </div>
          <div className="p-5 space-y-3">
            {data.topProducts.map((product, i) => (
              <div key={product.name} className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-md bg-brand text-brand-fg grid place-items-center text-2xs font-semibold shrink-0">
                  {i + 1}
                </span>
                <span className="flex-1 text-sm text-ink-primary truncate">{product.name}</span>
                <span className="text-sm font-semibold text-success tabular-nums">{product._sum.quantity}×</span>
              </div>
            ))}
            {data.topProducts.length === 0 && (
              <p className="py-10 text-center text-sm text-ink-muted">No sales yet today.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
