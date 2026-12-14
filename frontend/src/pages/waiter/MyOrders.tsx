import { useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../store/useToastStore';
import { formatCurrency, formatTime } from '../../lib/formatters';
import { CheckCircle, CreditCard, Banknote, QrCode, CheckSquare, ClipboardList, MoveRight } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { useSSE } from '../../hooks/useSSE';
import type { Order, OrderItem, Payment } from '../../types';
import BillModal from '../../components/shared/BillModal';
import UpiQrModal from '../../components/shared/UpiQrModal';
import TransferOrderModal from '../../components/shared/TransferOrderModal';

const itemStatusClass: Record<string, string> = {
  PENDING: 'bg-surface-3 text-ink-muted border-edge',
  COOKING: 'bg-warning-pale text-warning border-warning/30',
  READY: 'bg-success-pale text-success border-success/30',
  SERVED: 'bg-surface-3 text-ink-muted border-edge',
};

const orderStatusVariant = (status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'info' | 'pink' => {
  const m: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'info' | 'pink'> = {
    SERVED: 'success', PAID: 'success',
    COOKING: 'warning', PENDING: 'warning', PAYMENT_PENDING: 'pink',
    CANCELLED: 'danger', SENT: 'info',
  };
  return m[status] || 'neutral';
};

import { useQuery, useQueryClient } from '@tanstack/react-query';

export default function MyOrders() {
  const queryClient = useQueryClient();
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [activeBillOrder, setActiveBillOrder] = useState<Order | null>(null);
  const [activeUpiPayment, setActiveUpiPayment] = useState<Payment | null>(null);
  const [transferOrder, setTransferOrder] = useState<Order | null>(null);
  const addToast = useToastStore((s) => s.addToast);

  const { data: orders = [], isLoading: loading } = useQuery({
    queryKey: ['orders'],
    queryFn: async () => {
      // Skip terminal orders server-side; the waiter never acts on PAID/CANCELLED.
      const { data } = await api.get<Order[]>(
        '/orders?status=PENDING,COOKING,READY,SERVED,PAYMENT_PENDING,CREATED,SENT',
      );
      return data.filter((o) => {
        if (o.status === 'CANCELLED' || o.status === 'PAID') return false;
        if (o.status === 'PAYMENT_PENDING' && o.payment?.method === 'CASH') return false;
        return true;
      });
    },
  });

  useSSE({
    onOrderStatusUpdated: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
    onOrderReadyToServe: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
    onPaymentConfirmed: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
    onOrderItemUpdated: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
    onOrderCreated: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
  });

  const toggleItemSelection = (itemId: string) => {
    setSelectedItems(prev => { const next = new Set(prev); if (next.has(itemId)) next.delete(itemId); else next.add(itemId); return next; });
  };

  const handleMarkServed = async (orderId: string, availableReadyItems: OrderItem[]) => {
    const itemsToMove = availableReadyItems.filter(i => selectedItems.has(i.id));
    const finalItems = itemsToMove.length > 0 ? itemsToMove : availableReadyItems;
    const itemIds = finalItems.map(i => i.id);
    try {
      await api.patch(`/orders/${orderId}/items/status`, { itemIds, status: 'SERVED' });
      addToast('success', `Marked ${itemIds.length} item(s) as served`);
      setSelectedItems(new Set());
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
  };

  const handleInitiatePayment = async (orderId: string, method: string) => {
    try {
      const { data } = await api.post('/payments', { orderId, method });
      if (method === 'UPI') {
        if (data.upiQrData) {
          setActiveUpiPayment(data);
        } else {
          // UPI may be disabled/misconfigured; don't mislead the user.
          addToast('error', 'UPI QR is unavailable. Use demo/card/cash instead.');
        }
      } else if (method === 'CASH') {
        addToast('success', 'Cash payment pending. Hand to cashier.');
      } else if (method === 'CARD') {
        // Demo-friendly: try to confirm immediately (works when demo payments are enabled).
        try {
          await api.patch(`/payments/${data.id}/confirm`);
          addToast('success', 'Card payment confirmed (demo)');
        } catch {
          addToast('success', 'Card payment initiated. Awaiting cashier confirmation.');
        }
      } else {
        addToast('success', `${method} payment initiated`);
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['floors'] });
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed to process payment')); }
  };

  if (loading) return <PageLoader />;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <ClipboardList className="w-5 h-5 text-brand" aria-hidden="true" />
        <h1 className="font-display text-xl font-semibold text-ink-primary">My orders</h1>
        {orders.length > 0 && (
          <span className="text-xs font-medium px-2 py-0.5 bg-brand-pale border border-brand/30 rounded-full text-brand">
            {orders.length} active
          </span>
        )}
      </div>

      {orders.length === 0 ? (
        <div className="p-14 text-center bg-surface-2 border border-edge rounded-xl">
          <ClipboardList className="w-10 h-10 text-ink-disabled mx-auto mb-4" aria-hidden="true" />
          <p className="text-sm text-ink-muted">No active orders</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {orders.map(order => {
            const items = order.items || [];
            const allItemsServed = items.length > 0 && items.every((i) => i.itemStatus === 'SERVED');
            const readyItems = items.filter((i) => i.itemStatus === 'READY');
            const selectedReadyCount = readyItems.filter((i) => selectedItems.has(i.id)).length;
            const paymentStatus = order.payment?.status || 'UNPAID';
            const paymentMethod = order.payment?.method || null;
            const isPaid = paymentStatus === 'PAID';
            const totalAmount = items.reduce((s: number, i) => s + (i.subtotal || 0) + (i.taxAmount || 0), 0);

            return (
              <div
                key={order.id}
                className={`bg-surface-2 border rounded-xl p-5 shadow-soft ${
                  isPaid ? 'border-success/30' : readyItems.length > 0 ? 'border-warning/30' : 'border-edge'
                }`}
              >
                {/* Order header */}
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-ink-primary">{order.orderNumber}</h3>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Table {order.table?.number} · {formatTime(order.createdAt)}
                    </p>
                  </div>
                  <Badge variant={orderStatusVariant(order.status)} dot>{order.status}</Badge>
                </div>

                {/* Payment status */}
                <div className="flex gap-2 mb-4 flex-wrap">
                  <Badge variant={isPaid ? 'success' : paymentStatus === 'PENDING' ? 'warning' : 'neutral'}>
                    {isPaid ? `${paymentMethod || 'ONLINE'} paid` : paymentStatus}
                  </Badge>
                  {isPaid && paymentMethod === 'UPI' && <Badge variant="info">Online payment</Badge>}
                </div>

                {/* Items */}
                <div className="space-y-1.5 mb-4 bg-surface-1 p-3 rounded-lg border border-edge">
                  <h4 className="text-xs font-medium text-ink-muted mb-2">Items</h4>
                  {items.map((item) => {
                    const isReady = item.itemStatus === 'READY';
                    const isSelected = selectedItems.has(item.id);
                    const statusClass = itemStatusClass[item.itemStatus || 'PENDING'];
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isReady ? (
                            <button
                              onClick={() => toggleItemSelection(item.id)}
                              aria-label={`${isSelected ? 'Deselect' : 'Select'} ${item.name}`}
                              aria-pressed={isSelected}
                              className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected ? 'bg-brand border-brand' : 'border-surface-4 hover:border-brand'
                              }`}
                            >
                              {isSelected && <CheckSquare className="w-3.5 h-3.5 text-brand-fg" aria-hidden="true" />}
                            </button>
                          ) : (
                            <div className="w-5 h-5 shrink-0" aria-hidden="true" />
                          )}
                          <span className={`text-sm truncate ${item.itemStatus === 'SERVED' ? 'line-through text-ink-muted' : 'text-ink-primary'}`}>
                            <span className="font-semibold">{item.quantity}×</span> {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`text-2xs font-medium px-1.5 py-0.5 rounded border ${statusClass}`}>
                            {item.itemStatus || 'PENDING'}
                          </span>
                          <span className="text-xs font-medium text-ink-secondary w-16 text-right">{formatCurrency(item.subtotal)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pt-3 border-t border-edge">
                  <div>
                    <div className="text-xs text-ink-muted">
                      Subtotal: {formatCurrency(items.reduce((s: number, i) => s + (i.subtotal || 0), 0))}
                    </div>
                    <div className="text-xs text-ink-muted">
                      Tax: {formatCurrency(items.reduce((s: number, i) => s + (i.taxAmount || 0), 0))}
                    </div>
                    <div className="text-lg font-semibold text-brand mt-1">
                      {formatCurrency(totalAmount)}
                    </div>
                  </div>

                  <div className="flex gap-1.5 flex-wrap sm:justify-end">
                    {readyItems.length > 0 && (
                      <Button
                        size="sm"
                        icon={selectedReadyCount > 0 ? <CheckSquare className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                        onClick={() => handleMarkServed(order.id, readyItems)}
                      >
                        {selectedReadyCount > 0 ? `Serve ${selectedReadyCount}` : 'Serve all'}
                      </Button>
                    )}

                    {allItemsServed && !isPaid && order.status !== 'PAYMENT_PENDING' && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setActiveBillOrder(order)}>Bill</Button>
                        <Button size="sm" variant="outline" icon={<Banknote className="w-3.5 h-3.5" />} onClick={() => handleInitiatePayment(order.id, 'CASH')}>Cash</Button>
                        <Button size="sm" variant="outline" icon={<CreditCard className="w-3.5 h-3.5" />} onClick={() => handleInitiatePayment(order.id, 'CARD')}>Card</Button>
                        <Button size="sm" variant="outline" icon={<QrCode className="w-3.5 h-3.5" />} onClick={() => handleInitiatePayment(order.id, 'UPI')}>UPI</Button>
                      </>
                    )}

                    {!isPaid && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<MoveRight className="w-3.5 h-3.5" />}
                        onClick={() => setTransferOrder(order)}
                        className="border border-edge"
                      >
                        Transfer
                      </Button>
                    )}

                    {!isPaid && order.status === 'PAYMENT_PENDING' && (
                      <Badge variant="warning" dot>Awaiting payment</Badge>
                    )}

                    {isPaid && (
                      <Badge variant="success" dot>Payment received</Badge>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BillModal order={activeBillOrder} onClose={() => setActiveBillOrder(null)} />
      {activeUpiPayment && (
        <UpiQrModal
          upiData={activeUpiPayment.upiQrData}
          amount={activeUpiPayment.amount}
          onClose={() => setActiveUpiPayment(null)}
          onConfirmDemo={async () => {
            try {
              await api.patch(`/payments/${activeUpiPayment.id}/confirm`);
              addToast('success', 'UPI payment confirmed (demo)');
              setActiveUpiPayment(null);
              queryClient.invalidateQueries({ queryKey: ['orders'] });
              queryClient.invalidateQueries({ queryKey: ['floors'] });
            } catch (err: unknown) {
              addToast('error', getErrorMessage(err, 'Demo confirmation failed'));
            }
          }}
        />
      )}

      {transferOrder && (
        <TransferOrderModal
          isOpen={!!transferOrder}
          onClose={() => setTransferOrder(null)}
          orderId={transferOrder.id}
          currentTableId={transferOrder.tableId}
          currentTableNumber={transferOrder.table?.number || 0}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ['orders'] })}
        />
      )}
    </div>
  );
}
