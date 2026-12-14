import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { PageLoader } from '../../components/ui/Spinner';
import { formatCurrency, formatDateTime } from '../../lib/formatters';
import { getErrorMessage } from '../../lib/errors';
import { useToastStore } from '../../store/useToastStore';
import { LayoutGrid, List, History as HistoryIcon, RefreshCw } from 'lucide-react';
import api from '../../lib/api';
import type { Payment } from '../../types';

const methodStyle: Record<string, { text: string; badge: 'success' | 'info' | 'pink' }> = {
  CASH: { text: 'text-success', badge: 'success' },
  CARD: { text: 'text-info', badge: 'info' },
  UPI: { text: 'text-brand', badge: 'pink' },
};

interface PaymentHistoryResponse {
  payments: Payment[];
}

export default function CashierHistory() {
  const [data, setData] = useState<PaymentHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');
  const addToast = useToastStore((s) => s.addToast);

  const loadHistory = useCallback(async () => {
    // Defer state updates out of the effect body.
    await Promise.resolve();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<PaymentHistoryResponse>('/payments/history');
      setData(data);
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to load payment history');
      setError(msg);
      addToast('error', msg);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  if (loading) return <PageLoader />;
  const payments = data?.payments || [];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <HistoryIcon className="w-5 h-5 text-brand" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-ink-primary">Payment history</h1>
          <span className="text-xs font-medium px-2 py-0.5 bg-surface-2 border border-edge rounded-full text-ink-muted">
            {payments.length} record{payments.length === 1 ? '' : 's'}
          </span>
        </div>
        {/* View toggle */}
        <div className="flex p-1 bg-surface-2 border border-edge rounded-lg gap-1 w-fit" role="group" aria-label="View mode">
          {([['table', List, 'Table'], ['card', LayoutGrid, 'Cards']] as const).map(([mode, Icon, label]) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              aria-pressed={viewMode === mode}
              className={`flex items-center gap-1.5 px-3 min-h-[32px] text-xs font-medium rounded-md transition-colors ${
                viewMode === mode ? 'bg-brand text-brand-fg' : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-3'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-danger/20 bg-danger-pale px-4 py-3 text-sm text-danger">
          <span>{error}</span>
          <button type="button" onClick={loadHistory} className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 px-3 py-1.5 text-xs font-medium hover:bg-danger/10">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {viewMode === 'table' ? (
        <div className="bg-surface-2 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-surface-1 border-b border-edge">
                  {['Order', 'Table', 'Method', 'Amount', 'Confirmed by', 'Time'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-ink-muted whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {payments.map((p) => {
                  const style = methodStyle[p.method] || { text: 'text-ink-secondary', badge: 'neutral' as const };
                  return (
                    <tr key={p.id} className="hover:bg-surface-3/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" />
                          <span className="font-mono text-sm font-medium text-ink-primary">{p.order?.orderNumber || '—'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs font-medium px-2 py-1 bg-surface-3 border border-edge rounded text-ink-secondary">
                          T{p.order?.table?.number}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={style.badge}>{p.method}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-sm font-semibold tabular-nums ${style.text}`}>
                          {formatCurrency(p.amount)}
                        </span>
                        {p.method === 'CASH' && p.amountTendered && (
                          <div className="text-xs text-ink-muted mt-0.5">
                            Tendered {formatCurrency(p.amountTendered)} · Change {formatCurrency(p.change || 0)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-ink-secondary">{p.confirmedBy?.name || '—'}</td>
                      <td className="px-4 py-3 text-sm text-ink-muted whitespace-nowrap">{formatDateTime(p.createdAt)}</td>
                    </tr>
                  );
                })}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-14 text-center text-sm text-ink-muted">
                      No payment history records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {payments.map((p) => {
            const style = methodStyle[p.method] || { text: 'text-ink-secondary', badge: 'neutral' as const };
            return (
              <div
                key={p.id}
                className="bg-surface-2 border border-edge rounded-xl p-5 shadow-soft hover:border-surface-4 transition-colors"
              >
                <div className="flex items-start justify-between mb-4 pb-4 border-b border-edge gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-ink-muted mb-1">Order number</p>
                    <span className={`font-mono text-base font-semibold truncate ${style.text}`}>
                      {p.order?.orderNumber || '—'}
                    </span>
                  </div>
                  <Badge variant={style.badge}>{p.method}</Badge>
                </div>

                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="text-xs text-ink-muted mb-1">Amount paid</p>
                    <span className={`text-xl font-semibold tabular-nums ${style.text}`}>
                      {formatCurrency(p.amount)}
                    </span>
                    {p.method === 'CASH' && p.amountTendered && (
                      <div className="text-xs text-ink-muted mt-1 space-y-0.5">
                        <div>Tendered: <span className="text-ink-secondary font-medium">{formatCurrency(p.amountTendered)}</span></div>
                        <div>Change: <span className="text-success font-medium">{formatCurrency(p.change || 0)}</span></div>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-ink-muted mb-1">Table</p>
                    <span className="font-semibold text-base text-ink-primary">T{p.order?.table?.number}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-edge gap-2">
                  <div>
                    <p className="text-xs text-ink-muted">Confirmed by</p>
                    <p className="text-sm font-medium text-ink-secondary">{p.confirmedBy?.name || 'System'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-ink-muted">Date</p>
                    <p className="text-xs text-ink-muted">{formatDateTime(p.createdAt)}</p>
                  </div>
                </div>
              </div>
            );
          })}
          {payments.length === 0 && (
            <div className="col-span-full py-16 text-center">
              <LayoutGrid className="w-10 h-10 text-ink-disabled mx-auto mb-3" aria-hidden="true" />
              <p className="text-sm text-ink-muted">No payment history yet.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
