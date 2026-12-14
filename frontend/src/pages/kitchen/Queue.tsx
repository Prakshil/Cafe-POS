import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToastStore } from '../../store/useToastStore';
import { formatDuration } from '../../lib/formatters';
import { ChevronRight, Clock, CheckSquare, Flame, ChefHat, CheckCircle } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { useSSE } from '../../hooks/useSSE';
import type { Order, OrderItem } from '../../types';

const columns = [
  { status: 'PENDING', label: 'Pending', icon: Clock, badge: 'warning' as const, next: 'COOKING', accentText: 'text-warning', accentBorder: 'border-t-warning', accentBg: 'bg-warning-pale', dot: 'bg-warning' },
  { status: 'COOKING', label: 'Cooking', icon: Flame, badge: 'info' as const, next: 'READY', accentText: 'text-info', accentBorder: 'border-t-info', accentBg: 'bg-info-pale', dot: 'bg-info' },
  { status: 'READY', label: 'Ready', icon: CheckCircle, badge: 'success' as const, next: null, accentText: 'text-success', accentBorder: 'border-t-success', accentBg: 'bg-success-pale', dot: 'bg-success' },
];

export default function KitchenQueue() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const loadErrorShown = useRef(false);
  const addToast = useToastStore((s) => s.addToast);

  const fetchOrders = useCallback(async (): Promise<Order[] | null> => {
    try {
      // Only the states the kitchen renders — avoids streaming paid/cancelled history.
      const { data } = await api.get<Order[]>('/orders?status=PENDING,COOKING,READY,CREATED,SENT');
      loadErrorShown.current = false;
      return data;
    } catch (err: unknown) {
      if (!loadErrorShown.current) {
        loadErrorShown.current = true;
        addToast('error', getErrorMessage(err, 'Failed to load kitchen queue'));
      }
      return null; // keep last known queue
    }
  }, [addToast]);

  const refreshOrders = useCallback(async () => {
    const data = await fetchOrders();
    if (data) setOrders(data);
  }, [fetchOrders]);

  useSSE({ onOrderCreated: refreshOrders, onOrderStatusUpdated: refreshOrders, onOrderItemUpdated: refreshOrders });

  useEffect(() => {
    let active = true;
    fetchOrders().then((data) => {
      if (active && data) setOrders(data);
    });
    return () => {
      active = false;
    };
  }, [fetchOrders]);

  useEffect(() => { const i = setInterval(() => setTick(t => t + 1), 1000); return () => clearInterval(i); }, []);

  const activeKitchenOrders = orders.filter(
    (o) => !['SERVED', 'PAYMENT_PENDING', 'PAID', 'CANCELLED'].includes(o.status)
  );

  const toggleItemSelection = (itemId: string) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const moveSelectedItems = async (orderId: string, nextStatus: string, availableItems: OrderItem[]) => {
    const itemsToMove = availableItems.filter(i => selectedItems.has(i.id));
    const finalItems = itemsToMove.length > 0 ? itemsToMove : availableItems;
    const itemIds = finalItems.map(i => i.id);
    try {
      await api.patch(`/orders/${orderId}/items/status`, { itemIds, status: nextStatus });
      addToast('success', `Moved ${itemIds.length} item${itemIds.length === 1 ? '' : 's'} to ${nextStatus.toLowerCase()}`);
      setSelectedItems(new Set());
      void refreshOrders();
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to update items'));
    }
  };

  return (
    <div>
      {/* Page header */}
      <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-3">
          <ChefHat className="w-5 h-5 text-brand" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-ink-primary">Kitchen queue</h1>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="status-dot active" aria-hidden="true" />
          <span className="font-medium text-success">Live</span>
          <span className="text-ink-muted ml-1">
            {activeKitchenOrders.length} active order{activeKitchenOrders.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:h-[calc(100vh-11rem)]">
        {columns.map((col) => {
          const ColIcon = col.icon;
          const colOrders = activeKitchenOrders
            .map(o => ({ ...o, items: o.items.filter(i => i.itemStatus === col.status) }))
            .filter(o => o.items.length > 0);
          const totalItems = colOrders.reduce((sum, o) => sum + o.items.length, 0);

          return (
            <section
              key={col.status}
              className={`rounded-xl border border-edge border-t-2 ${col.accentBorder} bg-surface-1 overflow-y-auto p-3 flex flex-col gap-2.5 max-h-[70vh] md:max-h-none`}
              aria-label={`${col.label} column`}
            >
              {/* Column header */}
              <div className="flex items-center justify-between mb-1 px-1 shrink-0 sticky top-0 bg-surface-1 py-1">
                <div className="flex items-center gap-2">
                  <span className={`w-6 h-6 rounded-md grid place-items-center ${col.accentBg}`}>
                    <ColIcon className={`w-3.5 h-3.5 ${col.accentText}`} aria-hidden="true" />
                  </span>
                  <h2 className="text-sm font-semibold text-ink-primary">{col.label}</h2>
                </div>
                <Badge variant={col.badge}>{totalItems}</Badge>
              </div>

              <AnimatePresence>
                {colOrders.map((order) => {
                  const elapsed = Date.now() - new Date(order.updatedAt).getTime();
                  const isUrgent = col.status === 'PENDING' && elapsed > 15 * 60 * 1000;
                  const selectedInGroup = order.items.filter(i => selectedItems.has(i.id)).length;

                  return (
                    <motion.div
                      key={`${order.id}-${col.status}`}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      layout
                    >
                      <div className={`bg-surface-2 border rounded-lg p-3 shadow-soft ${isUrgent ? 'border-danger' : 'border-edge'}`}>
                        {/* Order header */}
                        <div className="flex items-center justify-between mb-2.5">
                          <span className="font-mono text-sm font-semibold text-ink-primary">{order.orderNumber}</span>
                          <div className="flex items-center gap-2">
                            <span className={`text-2xs font-medium px-1.5 py-0.5 rounded border border-edge bg-surface-3 text-ink-secondary`}>
                              T{order.table?.number}
                            </span>
                            <span className={`text-xs flex items-center gap-1 ${isUrgent ? 'text-danger font-medium' : 'text-ink-muted'}`}>
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              {formatDuration(order.updatedAt)}
                            </span>
                          </div>
                        </div>

                        {/* Items */}
                        <div className="space-y-0.5 mb-3">
                          {order.items.map(item => {
                            const isSelected = selectedItems.has(item.id);
                            return (
                              <button
                                key={item.id}
                                onClick={() => toggleItemSelection(item.id)}
                                aria-pressed={isSelected}
                                aria-label={`${isSelected ? 'Deselect' : 'Select'} ${item.quantity} ${item.name}`}
                                className={`w-full flex items-center gap-2 text-left p-1.5 rounded-md transition-colors ${
                                  isSelected ? 'bg-brand-pale' : 'hover:bg-surface-3'
                                }`}
                              >
                                <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  isSelected ? 'bg-brand border-brand' : 'border-surface-4'
                                }`} aria-hidden="true">
                                  {isSelected && <CheckSquare className="w-3 h-3 text-brand-fg" />}
                                </span>
                                <span className={`text-sm ${isSelected ? 'text-brand font-medium' : 'text-ink-primary'}`}>
                                  <span className="font-semibold">{item.quantity}×</span> {item.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Move button */}
                        {col.next && (
                          <Button
                            size="sm"
                            className="w-full"
                            onClick={() => moveSelectedItems(order.id, col.next!, order.items)}
                            icon={selectedInGroup > 0 ? <CheckSquare className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          >
                            {selectedInGroup > 0
                              ? `Move ${selectedInGroup} to ${col.next.toLowerCase()}`
                              : col.next === 'COOKING' ? 'Start all' : 'Mark ready'}
                          </Button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {colOrders.length === 0 && (
                <div className="flex-1 flex flex-col items-center justify-center py-10 gap-3">
                  <ColIcon className="w-8 h-8 text-ink-disabled/40" aria-hidden="true" />
                  <p className="text-sm text-ink-muted">
                    {col.status === 'PENDING' ? 'All caught up' : 'Nothing yet'}
                  </p>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
