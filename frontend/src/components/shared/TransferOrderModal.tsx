import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { X, Loader2, ArrowRight } from 'lucide-react';
import { Button } from '../ui/Button';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { Floor, Order } from '../../types';
import { useToastStore } from '../../store/useToastStore';

interface TransferOrderModalProps {
  orderId: string;
  currentTableId: string;
  currentTableNumber: number;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (newTableId: string) => void;
}

export default function TransferOrderModal({
  orderId,
  currentTableId,
  currentTableNumber,
  isOpen,
  onClose,
  onSuccess
}: TransferOrderModalProps) {
  const [floors, setFloors] = useState<Floor[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isOpen) return;

    const fetchFloors = async () => {
      setLoading(true);
      try {
        const { data } = await api.get('/floors');
        setFloors(data);
      } catch {
        addToast('error', 'Failed to load tables');
      } finally {
        setLoading(false);
      }
    };

    fetchFloors();
  }, [isOpen, addToast]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const transferMutation = useMutation({
    mutationFn: async (newTableId: string) => {
      const { data } = await api.patch(`/orders/${orderId}/transfer`, { newTableId });
      return data;
    },
    onMutate: async (newTableId) => {
      // Cancel any outgoing refetches (so they don't overwrite our optimistic update)
      await queryClient.cancelQueries({ queryKey: ['orders'] });
      await queryClient.cancelQueries({ queryKey: ['floors'] });

      const previousOrders = queryClient.getQueryData<Order[]>(['orders']);
      const previousFloors = queryClient.getQueryData<Floor[]>(['floors']);

      if (previousOrders) {
        queryClient.setQueryData<Order[]>(['orders'], (old) =>
          old?.map(o => o.id === orderId ? { ...o, tableId: newTableId } : o)
        );
      }

      if (previousFloors) {
        queryClient.setQueryData<Floor[]>(['floors'], (old) =>
          old?.map(f => ({
            ...f,
            tables: f.tables.map(t => {
              if (t.id === currentTableId) return { ...t, isOccupied: false };
              if (t.id === newTableId) return { ...t, isOccupied: true };
              return t;
            })
          }))
        );
      }

      return { previousOrders, previousFloors };
    },
    onError: (err: unknown, _newTableId, context) => {
      if (context?.previousOrders) {
        queryClient.setQueryData(['orders'], context.previousOrders);
      }
      if (context?.previousFloors) {
        queryClient.setQueryData(['floors'], context.previousFloors);
      }
      addToast('error', getErrorMessage(err, 'Transfer failed'));
    },
    onSuccess: () => {
      addToast('success', 'Order transferred successfully');
      onSuccess?.(selectedTableId!);
      onClose();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['floors'] });
    },
  });

  const handleTransfer = async () => {
    if (!selectedTableId || transferMutation.isPending) return;
    transferMutation.mutate(selectedTableId);
  };

  const selectedTable = floors.flatMap(f => f.tables).find(t => t.id === selectedTableId);

  return (
    <AnimatePresence>
      {isOpen && (
        <div key="transfer-order-modal" className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 16 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-order-title"
            className="relative w-full max-w-2xl bg-surface-1 border border-edge rounded-2xl overflow-hidden flex flex-col max-h-[90vh] shadow-modal"
          >
            <div className="px-6 py-4 flex items-center justify-between border-b border-edge">
              <div>
                <h3 id="transfer-order-title" className="text-base font-semibold text-ink-primary">Transfer order</h3>
                <p className="text-xs text-ink-muted mt-0.5">Moving from table {currentTableNumber}</p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close transfer dialog"
                className="grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-3 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3" role="status" aria-live="polite">
                  <Loader2 className="w-8 h-8 text-brand animate-spin" aria-hidden="true" />
                  <p className="text-sm text-ink-muted">Loading tables…</p>
                </div>
              ) : (
                <div className="space-y-8">
                  {floors.map((floor) => (
                    <div key={floor.id}>
                      <h4 className="text-2xs font-semibold tracking-wide uppercase text-ink-muted mb-3 border-b border-edge pb-2">
                        {floor.name}
                      </h4>
                      <div className="grid grid-cols-3 xs:grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-3">
                        {floor.tables.map((table) => {
                          const isCurrent = table.id === currentTableId;
                          const isOccupied = table.isOccupied;
                          const isSelected = table.id === selectedTableId;
                          const disabled = isCurrent || isOccupied;

                          return (
                            <button
                              key={table.id}
                              disabled={disabled}
                              onClick={() => setSelectedTableId(table.id)}
                              aria-pressed={isSelected}
                              aria-label={`Table ${table.number}, ${table.seats} seats${isCurrent ? ', current table' : isOccupied ? ', occupied' : ''}`}
                              className={`
                                relative aspect-square flex flex-col items-center justify-center rounded-lg border transition-colors
                                ${isSelected
                                  ? 'bg-brand border-brand text-brand-fg ring-2 ring-brand/40'
                                  : isCurrent
                                    ? 'bg-surface-3 border-edge opacity-50 cursor-not-allowed'
                                    : isOccupied
                                      ? 'bg-danger-pale border-danger/30 text-danger cursor-not-allowed'
                                      : 'bg-surface-2 border-edge text-ink-secondary hover:border-brand hover:text-brand'
                                }
                              `}
                            >
                              <span className="text-sm font-semibold">T{table.number}</span>
                              <span className="text-2xs opacity-70">{table.seats} seats</span>
                              {isOccupied && !isCurrent && (
                                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-danger rounded-full" aria-hidden="true" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-edge bg-surface-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex flex-col">
                  <span className="text-2xs font-medium text-ink-muted uppercase tracking-wide">From</span>
                  <span className="text-sm font-semibold text-ink-primary">Table {currentTableNumber}</span>
                </div>
                <ArrowRight className="w-4 h-4 text-brand" aria-hidden="true" />
                <div className="flex flex-col">
                  <span className="text-2xs font-medium text-ink-muted uppercase tracking-wide">To</span>
                  <span className={`text-sm font-semibold ${selectedTable ? 'text-brand' : 'text-ink-muted'}`}>
                    {selectedTable ? `Table ${selectedTable.number}` : 'Select a table'}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 justify-end">
                <Button variant="ghost" onClick={onClose} className="border border-edge">
                  Cancel
                </Button>
                <Button
                  disabled={!selectedTableId || transferMutation.isPending}
                  loading={transferMutation.isPending}
                  onClick={handleTransfer}
                >
                  Confirm transfer
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
