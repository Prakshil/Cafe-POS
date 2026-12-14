import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PageLoader } from '../../components/ui/Spinner';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { useToastStore } from '../../store/useToastStore';
import { Play, Square, Clock, Zap } from 'lucide-react';
import { formatDateTime, formatCurrency } from '../../lib/formatters';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { PosSession } from '../../types';
import { useBranchStore } from '../../store/useBranchStore';

export default function Session() {
  const [activeSession, setActiveSession] = useState<PosSession | null>(null);
  const [history, setHistory] = useState<PosSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const addToast = useToastStore((s) => s.addToast);
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);

  const fetchData = useCallback(async () => {
    if (!selectedBranchId) return;
    try {
      const [active, hist] = await Promise.all([
        api.get<PosSession | null>(`/session/active?branchId=${selectedBranchId}`),
        api.get<PosSession[]>(`/session/history?branchId=${selectedBranchId}`)
      ]);
      setActiveSession(active.data); setHistory(hist.data);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to load session data'));
    } finally { setLoading(false); }
  }, [selectedBranchId, addToast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleOpen = async () => {
    if (!selectedBranchId) return;
    setActionLoading(true);
    try { await api.post('/session/open', { branchId: selectedBranchId }); addToast('success', 'Session opened!'); fetchData(); }
    catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); } finally { setActionLoading(false); }
  };

  const handleClose = async () => {
    if (!selectedBranchId) return;
    setConfirmClose(false);
    setActionLoading(true);
    try { await api.post('/session/close', { branchId: selectedBranchId }); addToast('info', 'Session is closing…'); fetchData(); }
    catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); } finally { setActionLoading(false); }
  };

  if (loading) return <PageLoader />;

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <p className="text-xs font-medium text-brand mb-1">Admin console</p>
        <h1 className="font-display text-2xl font-semibold text-ink-primary">Session</h1>
        <p className="text-sm text-ink-muted mt-0.5">Manage POS sessions for this branch.</p>
      </div>

      {activeSession ? (
        <section className="p-5 sm:p-6 mb-6 bg-surface-1 border border-success/30 rounded-xl shadow-soft">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-success-pale border border-success/25 rounded-xl grid place-items-center shrink-0">
                <Play className="w-5 h-5 text-success" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <h2 className="font-display text-base font-semibold text-ink-primary">Session active</h2>
                  <Badge variant="success" dot>Live</Badge>
                </div>
                <p className="text-sm text-ink-muted">
                  Opened {formatDateTime(activeSession.openedAt)} by{' '}
                  <span className="text-ink-secondary font-medium">
                    {activeSession.openedBy?.name || activeSession.openedBy?.email}
                  </span>
                </p>
              </div>
            </div>
            <Button variant="danger" icon={<Square className="w-4 h-4" />} loading={actionLoading} onClick={() => setConfirmClose(true)} className="w-fit">
              Close session
            </Button>
          </div>
        </section>
      ) : (
        <section className="p-14 text-center mb-6 bg-surface-1 border border-edge rounded-xl shadow-soft">
          <div className="w-14 h-14 bg-surface-3 border border-edge rounded-xl mx-auto grid place-items-center mb-5">
            <Clock className="w-7 h-7 text-ink-disabled" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary mb-1.5">No active session</h2>
          <p className="text-sm text-ink-muted mb-6">Open a session to start taking orders at this branch.</p>
          <Button size="lg" icon={<Play className="w-4 h-4" />} loading={actionLoading} onClick={handleOpen}>
            Open session
          </Button>
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="px-5 py-4 border-b border-edge flex items-center gap-2">
            <Zap className="w-4 h-4 text-warning" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-ink-primary">Session history</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="bg-surface-2 border-b border-edge">
                  {['Opened', 'Closed', 'Opened by', 'Orders', 'Total sales', 'Status'].map(h => (
                    <th key={h} className="px-5 py-3 text-left text-xs font-medium text-ink-muted whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.map(s => (
                  <tr key={s.id} className="hover:bg-surface-2/60 transition-colors">
                    <td className="px-5 py-3 text-sm text-ink-primary whitespace-nowrap">{formatDateTime(s.openedAt)}</td>
                    <td className="px-5 py-3 text-sm text-ink-secondary whitespace-nowrap">{s.closedAt ? formatDateTime(s.closedAt) : '—'}</td>
                    <td className="px-5 py-3 text-sm text-ink-secondary">{s.openedBy?.name || s.openedBy?.email}</td>
                    <td className="px-5 py-3 text-sm font-medium text-ink-primary tabular-nums">{s._count?.orders || 0}</td>
                    <td className="px-5 py-3 text-sm font-semibold text-success tabular-nums">{formatCurrency(s.totalSales)}</td>
                    <td className="px-5 py-3">
                      <Badge variant={s.isActive ? 'success' : 'neutral'} dot>{s.isActive ? 'Active' : 'Closed'}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmModal
        isOpen={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={handleClose}
        loading={actionLoading}
        title="Close session?"
        message="Staff will be blocked from creating new orders until a session is opened again."
        confirmLabel="Close session"
      />
    </div>
  );
}
