import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { PageLoader } from '../../components/ui/Spinner';
import { useSSE } from '../../hooks/useSSE';
import api from '../../lib/api';
import type { Floor, Table } from '../../types';
import TransferOrderModal from '../../components/shared/TransferOrderModal';
import { MoveRight, LayoutGrid } from 'lucide-react';

const shapeStyles: Record<string, string> = { ROUND: 'rounded-full', SQUARE: 'rounded-xl', RECTANGLE: 'rounded-xl' };
const shapeSizes: Record<string, string> = { ROUND: 'w-20 h-20', SQUARE: 'w-20 h-20', RECTANGLE: 'w-28 h-16' };

import { useQuery, useQueryClient } from '@tanstack/react-query';

export default function FloorView() {
  const queryClient = useQueryClient();
  const [activeFloor, setActiveFloor] = useState(0);
  const [transferTable, setTransferTable] = useState<Table | null>(null);
  const navigate = useNavigate();

  const { data: floors = [], isLoading: loading } = useQuery({
    queryKey: ['floors'],
    queryFn: async () => {
      const { data } = await api.get<Floor[]>('/floors');
      return data;
    },
  });

  useSSE({
    onOrderCreated: () => queryClient.invalidateQueries({ queryKey: ['floors'] }),
    onOrderStatusUpdated: () => queryClient.invalidateQueries({ queryKey: ['floors'] }),
    onOrderReadyToServe: () => queryClient.invalidateQueries({ queryKey: ['floors'] }),
    onPaymentConfirmed: () => queryClient.invalidateQueries({ queryKey: ['floors'] }),
    onOrderItemUpdated: () => queryClient.invalidateQueries({ queryKey: ['floors'] }),
  });

  if (loading) return <PageLoader />;
  const currentFloor = floors[activeFloor];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <LayoutGrid className="w-5 h-5 text-brand" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-ink-primary">Floor view</h1>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-2 text-ink-secondary">
            <span className="w-2.5 h-2.5 rounded-full bg-success" aria-hidden="true" /> Available
          </span>
          <span className="inline-flex items-center gap-2 text-ink-secondary">
            <span className="w-2.5 h-2.5 rounded-full bg-danger" aria-hidden="true" /> Occupied
          </span>
        </div>
      </div>

      {/* Floor tabs */}
      {floors.length > 1 && (
        <div className="flex items-center gap-1.5 mb-4 overflow-x-auto pb-1 scrollbar-none" role="tablist" aria-label="Floors">
          {floors.map((f, i) => (
            <button
              key={f.id}
              onClick={() => setActiveFloor(i)}
              role="tab"
              aria-selected={i === activeFloor}
              className={`px-3.5 min-h-[36px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                i === activeFloor
                  ? 'bg-brand text-brand-fg'
                  : 'bg-surface-2 text-ink-muted border border-edge hover:text-ink-secondary hover:border-surface-4'
              }`}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      {currentFloor && (
        <div className="relative min-h-[420px] sm:min-h-[600px] bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="absolute inset-0 dot-grid opacity-60" aria-hidden="true">
            {currentFloor.tables.map((table) => {
              const isOccupied = table.isOccupied === true;
              return (
                <div
                  key={table.id}
                  className="absolute transform -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${table.posX}%`, top: `${table.posY}%` }}
                >
                  <motion.div whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.96 }}>
                    <button
                      onClick={() => navigate(`/waiter/order?tableId=${table.id}&tableNumber=${table.number}`)}
                      aria-label={`Table ${table.number}, ${table.seats} seats, ${isOccupied ? 'occupied' : 'available'}`}
                      className={`${shapeSizes[table.shape]} ${shapeStyles[table.shape]} flex flex-col items-center justify-center border-2 transition-colors ${
                        isOccupied
                          ? 'bg-danger-pale border-danger/60 hover:border-danger'
                          : 'bg-success-pale border-success/50 hover:border-success'
                      }`}
                    >
                      <span className="text-sm font-semibold text-ink-primary">T{table.number}</span>
                      <span className={`text-2xs font-medium mt-0.5 ${isOccupied ? 'text-danger' : 'text-success'}`}>
                        {isOccupied ? 'Occupied' : `${table.seats} seats`}
                      </span>
                    </button>
                    {isOccupied && table.activeOrderId && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setTransferTable(table);
                        }}
                        className="absolute -top-2.5 -right-2.5 w-8 h-8 bg-surface-1 border border-edge rounded-full grid place-items-center text-ink-muted hover:text-brand hover:border-brand shadow-soft transition-colors"
                        title="Transfer table"
                        aria-label={`Transfer table ${table.number}`}
                      >
                        <MoveRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </motion.div>
                </div>
              );
            })}
          </div>

          {currentFloor.tables.length === 0 && (
            <div className="absolute inset-0 grid place-items-center">
              <p className="text-sm text-ink-muted">No tables configured on this floor.</p>
            </div>
          )}
        </div>
      )}

      {floors.length === 0 && (
        <div className="p-14 text-center bg-surface-2 border border-edge rounded-xl">
          <p className="text-sm text-ink-muted">No floors configured yet.</p>
        </div>
      )}

      {transferTable && (
        <TransferOrderModal
          isOpen={!!transferTable}
          onClose={() => setTransferTable(null)}
          orderId={transferTable.activeOrderId ?? ''}
          currentTableId={transferTable.id}
          currentTableNumber={transferTable.number}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ['floors'] })}
        />
      )}
    </div>
  );
}
