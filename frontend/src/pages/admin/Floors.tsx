import { useCallback, useEffect, useState, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/Spinner';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { useToastStore } from '../../store/useToastStore';
import { Plus, Trash2, Map as MapIcon, MousePointerClick } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { Floor } from '../../types';
import { useBranchStore } from '../../store/useBranchStore';

const shapeStyles: Record<string, string> = {
  ROUND: 'rounded-full',
  SQUARE: 'rounded-xl',
  RECTANGLE: 'rounded-xl',
};
const shapeSize: Record<string, string> = {
  ROUND: 'w-16 h-16',
  SQUARE: 'w-16 h-16',
  RECTANGLE: 'w-24 h-14',
};

export default function Floors() {
  const [floors, setFloors] = useState<Floor[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFloor, setActiveFloor] = useState(0);
  const [showAddFloor, setShowAddFloor] = useState(false);
  const [showAddTable, setShowAddTable] = useState(false);
  const [floorName, setFloorName] = useState('');
  const [pendingPos, setPendingPos] = useState({ posX: 50, posY: 50 });
  const [tableForm, setTableForm] = useState({ number: '', seats: '4', shape: 'SQUARE' });
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const draggingIdRef = useRef<string | null>(null);
  const wasDraggingRef = useRef(false);

  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const addToast = useToastStore((s) => s.addToast);

  const fetchFloors = useCallback(async () => {
    if (!selectedBranchId) return;
    try {
      const { data } = await api.get<Floor[]>(`/floors?branchId=${selectedBranchId}`);
      setFloors(data);
    } catch {
      addToast('error', 'Failed to load floors');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, addToast]);

  useEffect(() => { fetchFloors(); }, [fetchFloors]);

  const handleAddFloor = async () => {
    if (!floorName || !selectedBranchId) return;
    try {
      await api.post('/floors', { name: floorName, branchId: selectedBranchId });
      addToast('success', 'Floor created');
      setShowAddFloor(false); setFloorName(''); fetchFloors();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
  };

  const handleAddTable = async () => {
    const floor = floors[activeFloor];
    if (!floor || !tableForm.number) return;
    try {
      await api.post(`/floors/${floor.id}/tables`, {
        number: parseInt(tableForm.number), seats: parseInt(tableForm.seats),
        shape: tableForm.shape, posX: pendingPos.posX, posY: pendingPos.posY,
      });
      addToast('success', 'Table added');
      setShowAddTable(false); setTableForm({ number: '', seats: '4', shape: 'SQUARE' }); fetchFloors();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
  };

  const handleDeleteTable = async () => {
    if (!deleteConfirmId) return;
    try {
      await api.delete(`/floors/tables/${deleteConfirmId}`);
      addToast('success', 'Table deleted');
      setDeleteConfirmId(null); fetchFloors();
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Delete failed: orders might be active'));
      setDeleteConfirmId(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, tableId: string) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    draggingIdRef.current = tableId;
    if (canvasRef.current) canvasRef.current.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingIdRef.current || !canvasRef.current) return;
    wasDraggingRef.current = true;
    const rect = canvasRef.current.getBoundingClientRect();
    let x = ((e.clientX - rect.left) / rect.width) * 100;
    let y = ((e.clientY - rect.top) / rect.height) * 100;
    x = Math.max(0, Math.min(100, x));
    y = Math.max(0, Math.min(100, y));
    setFloors(prev => {
      const newFloors = [...prev];
      const floor = newFloors[activeFloor];
      const tableIndex = floor.tables.findIndex((t) => t.id === draggingIdRef.current);
      if (tableIndex > -1) floor.tables[tableIndex] = { ...floor.tables[tableIndex], posX: x, posY: y };
      return newFloors;
    });
  };

  const handlePointerUp = async (e: React.PointerEvent) => {
    if (!draggingIdRef.current) return;
    if (canvasRef.current) canvasRef.current.releasePointerCapture(e.pointerId);
    const tableId = draggingIdRef.current;
    draggingIdRef.current = null;
    const floor = floors[activeFloor];
    const table = floor.tables.find((t) => t.id === tableId);
    if (table) {
      try { await api.patch(`/floors/tables/${table.id}`, { posX: table.posX, posY: table.posY }); addToast('success', 'Position saved'); }
      catch { addToast('error', 'Failed to save position'); }
    }
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (wasDraggingRef.current) { wasDraggingRef.current = false; return; }
    if ((e.target as HTMLElement).closest('.table-component')) return;
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setPendingPos({ posX: x, posY: y });
    setShowAddTable(true);
  };

  if (loading) return <PageLoader />;
  const currentFloor = floors[activeFloor];

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Floors &amp; tables</h1>
          <p className="text-sm text-ink-muted mt-0.5">Design your restaurant layout.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowAddFloor(true)} icon={<Plus className="w-4 h-4" />} size="sm">
            Add floor
          </Button>
          {currentFloor && (
            <Button onClick={() => { setPendingPos({ posX: 50, posY: 50 }); setShowAddTable(true); }} icon={<Plus className="w-4 h-4" />} size="sm">
              Add table
            </Button>
          )}
        </div>
      </div>

      {/* Floor tabs */}
      {floors.length > 0 && (
        <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1 scrollbar-none" role="tablist" aria-label="Floors">
          {floors.map((floor, i) => (
            <button
              key={floor.id}
              onClick={() => setActiveFloor(i)}
              role="tab"
              aria-selected={i === activeFloor}
              className={`px-4 min-h-[38px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                i === activeFloor
                  ? 'bg-brand text-brand-fg'
                  : 'bg-surface-2 border border-edge text-ink-muted hover:text-ink-secondary hover:border-surface-4'
              }`}
            >
              {floor.name} <span className="opacity-70">({floor.tables.length})</span>
            </button>
          ))}
        </div>
      )}

      {/* Legend */}
      {currentFloor && (
        <div className="flex flex-wrap items-center gap-4 mb-4 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-full border border-edge bg-surface-2" aria-hidden="true" /> Round</span>
          <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded border border-edge bg-surface-2" aria-hidden="true" /> Square</span>
          <span className="flex items-center gap-1.5"><span className="w-6 h-4 rounded border border-edge bg-surface-2" aria-hidden="true" /> Rectangle</span>
          <span className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-2 border border-edge rounded-lg text-2xs">
            <MousePointerClick className="w-3.5 h-3.5" aria-hidden="true" />
            Click the map to place a table
          </span>
        </div>
      )}

      {/* Floor canvas */}
      {currentFloor ? (
        <div className="overflow-hidden relative min-h-[550px] bg-surface-1 border border-edge rounded-xl shadow-soft">
          <div
            ref={canvasRef}
            onClick={handleCanvasClick}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="absolute inset-0 cursor-crosshair touch-none dot-grid"
            role="application"
            aria-label={`${currentFloor.name} layout editor`}
          >
            {currentFloor.tables.map((table) => (
              <div
                key={table.id}
                onPointerDown={(e) => { wasDraggingRef.current = false; handlePointerDown(e, table.id); }}
                onClick={(e) => e.stopPropagation()}
                className="absolute group z-10 hover:z-20 transform -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing table-component"
                style={{ left: `${table.posX}%`, top: `${table.posY}%` }}
              >
                <div
                  className={`${shapeSize[table.shape]} ${shapeStyles[table.shape]} border-2 border-brand/50 flex flex-col items-center justify-center bg-surface-2 transition-colors group-hover:border-brand shadow-soft`}
                >
                  <span className="text-sm font-semibold text-ink-primary">T{table.number}</span>
                  <span className="text-2xs text-ink-muted">{table.seats} seats</span>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(table.id); }}
                  aria-label={`Delete table ${table.number}`}
                  className="absolute -top-2.5 -right-2.5 w-6 h-6 bg-danger-strong text-white rounded-full grid place-items-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow-soft"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-14 text-center bg-surface-1 border border-edge rounded-xl shadow-soft">
          <MapIcon className="w-10 h-10 text-ink-disabled mx-auto mb-4" aria-hidden="true" />
          <p className="text-sm text-ink-muted">No floors yet. Create one to get started.</p>
        </div>
      )}

      {/* Add floor modal */}
      <Modal isOpen={showAddFloor} onClose={() => setShowAddFloor(false)} title="Add floor" size="sm">
        <div className="p-6 space-y-4">
          <Input label="Floor name" placeholder="e.g. Ground floor" value={floorName} onChange={(e) => setFloorName(e.target.value)} required />
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowAddFloor(false)} className="flex-1 border border-edge">Cancel</Button>
            <Button onClick={handleAddFloor} className="flex-1">Create floor</Button>
          </div>
        </div>
      </Modal>

      {/* Add table modal */}
      <Modal isOpen={showAddTable} onClose={() => setShowAddTable(false)} title="Add table" size="sm">
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Table number" type="number" inputMode="numeric" placeholder="1" value={tableForm.number} onChange={(e) => setTableForm(f => ({ ...f, number: e.target.value }))} required />
            <Input label="Seats" type="number" inputMode="numeric" placeholder="4" value={tableForm.seats} onChange={(e) => setTableForm(f => ({ ...f, seats: e.target.value }))} />
          </div>
          <div>
            <p className="block text-xs font-medium text-ink-secondary mb-1.5">Shape</p>
            <div className="grid grid-cols-3 gap-2">
              {(['SQUARE', 'ROUND', 'RECTANGLE'] as const).map(shape => (
                <button
                  key={shape}
                  type="button"
                  onClick={() => setTableForm(f => ({ ...f, shape }))}
                  aria-pressed={tableForm.shape === shape}
                  className={`min-h-[40px] rounded-lg text-xs font-medium border transition-colors ${
                    tableForm.shape === shape
                      ? 'border-brand bg-brand-pale text-brand'
                      : 'border-edge bg-surface-2 text-ink-muted hover:bg-surface-3 hover:text-ink-secondary'
                  }`}
                >
                  {shape.charAt(0) + shape.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowAddTable(false)} className="flex-1 border border-edge">Cancel</Button>
            <Button onClick={handleAddTable} className="flex-1">Add table</Button>
          </div>
        </div>
      </Modal>

      <ConfirmModal isOpen={!!deleteConfirmId} onClose={() => setDeleteConfirmId(null)} onConfirm={handleDeleteTable}
        title="Delete table" message="Delete this table? This cannot be undone." confirmLabel="Delete table" danger />
    </div>
  );
}
