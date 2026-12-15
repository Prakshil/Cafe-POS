import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/Spinner';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { useToastStore } from '../../store/useToastStore';
import { UserPlus, Mail, Send, Trash2, Users as UsersIcon, RotateCcw } from 'lucide-react';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { User } from '../../types';
import { useBranchStore } from '../../store/useBranchStore';

const roleAvatar: Record<string, string> = {
  ADMIN: 'bg-brand text-brand-fg',
  WAITER: 'bg-success text-[#062018]',
  KITCHEN: 'bg-warning text-[#241A02]',
  CASHIER: 'bg-info text-[#06202e]',
};
const roleText: Record<string, string> = {
  ADMIN: 'text-brand',
  WAITER: 'text-success',
  KITCHEN: 'text-warning',
  CASHIER: 'text-info',
};

export default function Staff() {
  const [staff, setStaff] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('WAITER');
  const [inviteName, setInviteName] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  type StaffAction = { type: 'disable' | 'role' | 'delete'; id: string; label: string; role?: string };
  const [confirmAction, setConfirmAction] = useState<StaffAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const addToast = useToastStore((s) => s.addToast);
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);

  const fetchStaff = useCallback(async () => {
    if (!selectedBranchId) return;
    try {
      const { data } = await api.get<User[]>(`/admin/staff?branchId=${selectedBranchId}`);
      setStaff(data);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to load staff'));
    } finally { setLoading(false); }
  }, [selectedBranchId, addToast]);
  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  const handleInvite = async () => {
    if (!inviteEmail) return;
    setInviteLoading(true);
    try {
      const { data } = await api.post<{ emailSent?: boolean; message?: string }>('/admin/staff', {
        email: inviteEmail,
        role: inviteRole,
        name: inviteName,
        branchIds: selectedBranchId ? [selectedBranchId] : [],
      });
      if (data?.emailSent === false) {
        addToast('warning', data.message || `Invite created for ${inviteEmail}, but email could not be sent.`);
      } else {
        addToast('success', data?.message || `Invite sent to ${inviteEmail}`);
      }
      setShowInvite(false); setInviteEmail(''); setInviteName('');
      fetchStaff();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed to invite')); }
    finally { setInviteLoading(false); }
  };

  const handleResend = async (id: string) => {
    try { await api.post(`/admin/staff/${id}/resend-invite`); addToast('success', 'Invite resent'); }
    catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
  };

  const handleEnable = async (id: string) => {
    try { await api.patch(`/admin/staff/${id}/enable`); addToast('success', 'User access restored'); fetchStaff(); }
    catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed to re-enable')); }
  };

  const runConfirmedAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    try {
      if (confirmAction.type === 'disable') {
        await api.delete(`/admin/staff/${confirmAction.id}`);
        addToast('success', 'User disabled');
      } else if (confirmAction.type === 'role') {
        await api.patch(`/admin/staff/${confirmAction.id}/role`, { role: confirmAction.role });
        addToast('success', 'Role updated');
      } else {
        await api.delete(`/admin/staff/${confirmAction.id}/permanent`);
        addToast('success', 'User permanently deleted');
      }
      setConfirmAction(null);
      fetchStaff();
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to update user'));
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) return <PageLoader />;

  const statusBadge = (status: string) => {
    const m: Record<string, 'success' | 'warning' | 'danger'> = { ACTIVE: 'success', PENDING: 'warning', DISABLED: 'danger' };
    return <Badge variant={m[status] || 'neutral'} dot>{status}</Badge>;
  };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Staff</h1>
          <p className="text-sm text-ink-muted mt-0.5">{staff.length} team member{staff.length === 1 ? '' : 's'}.</p>
        </div>
        <Button icon={<UserPlus className="w-4 h-4" />} onClick={() => setShowInvite(true)} className="w-fit">
          Invite staff
        </Button>
      </div>

      {staff.length === 0 ? (
        <div className="p-14 text-center bg-surface-1 border border-edge rounded-xl shadow-soft">
          <div className="w-14 h-14 bg-surface-3 border border-edge rounded-xl mx-auto grid place-items-center mb-5">
            <UsersIcon className="w-7 h-7 text-ink-disabled" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary mb-1.5">No staff yet</h2>
          <p className="text-sm text-ink-muted mb-6">Start by inviting your first team member.</p>
          <Button icon={<UserPlus className="w-4 h-4" />} onClick={() => setShowInvite(true)}>Invite staff</Button>
        </div>
      ) : (
        <div className="bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="bg-surface-2 border-b border-edge">
                  {['Member', 'Email', 'Role', 'Status', 'Actions'].map(h => (
                    <th key={h} className="px-5 py-3 text-left text-xs font-medium text-ink-muted whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {staff.map((s, i) => (
                  <motion.tr
                    key={s.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.03 }}
                    className="hover:bg-surface-2/60 transition-colors"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg grid place-items-center text-xs font-semibold shrink-0 ${roleAvatar[s.role] || 'bg-surface-4 text-ink-secondary'}`}>
                          {(s.name || s.email)[0].toUpperCase()}
                        </div>
                        <span className="text-sm font-medium text-ink-primary">{s.name || '—'}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-sm text-ink-secondary">{s.email}</td>
                    <td className="px-5 py-3">
                      <label className="sr-only" htmlFor={`role-${s.id}`}>Role for {s.name || s.email}</label>
                      <select
                        id={`role-${s.id}`}
                        value={s.role}
                        onChange={(e) => {
                          const role = e.target.value;
                          if (role !== s.role) setConfirmAction({ type: 'role', id: s.id, label: s.name || s.email, role });
                        }}
                        className={`text-xs px-2.5 py-1.5 min-h-[34px] rounded-lg border border-edge bg-surface-2 font-medium focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none cursor-pointer ${roleText[s.role] || 'text-ink-secondary'}`}
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="CASHIER">Cashier</option>
                        <option value="KITCHEN">Kitchen</option>
                        <option value="WAITER">Waiter</option>
                      </select>
                    </td>
                    <td className="px-5 py-3">{statusBadge(s.status)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        {s.status === 'PENDING' && (
                          <button
                            onClick={() => handleResend(s.id)}
                            aria-label={`Resend invite to ${s.email}`}
                            title="Resend invite"
                            className="grid place-items-center w-8 h-8 rounded-lg text-ink-muted hover:text-success hover:bg-success-pale transition-colors"
                          >
                            <Send className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {s.status !== 'DISABLED' && (
                          <button
                            onClick={() => setConfirmAction({ type: 'disable', id: s.id, label: s.name || s.email })}
                            aria-label={`Disable ${s.name || s.email}`}
                            title="Disable user"
                            className="grid place-items-center w-8 h-8 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-pale transition-colors"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {s.status === 'DISABLED' && (
                          <>
                            <button
                              onClick={() => handleEnable(s.id)}
                              title="Re-enable access"
                              className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-lg text-xs font-medium text-ink-secondary border border-edge hover:text-success hover:bg-success-pale hover:border-success/30 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              Enable
                            </button>
                            <button
                              onClick={() => setConfirmAction({ type: 'delete', id: s.id, label: s.name || s.email })}
                              aria-label={`Permanently delete ${s.name || s.email}`}
                              title="Permanently delete"
                              className="grid place-items-center w-8 h-8 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-pale transition-colors"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmedAction}
        loading={actionLoading}
        title={confirmAction?.type === 'delete' ? 'Permanently delete user?' : confirmAction?.type === 'role' ? 'Change role?' : 'Disable user?'}
        message={confirmAction?.type === 'delete'
          ? `Permanently delete ${confirmAction.label}? This cannot be undone.`
          : confirmAction?.type === 'role'
            ? `Change ${confirmAction.label}'s role to ${confirmAction.role}?`
            : `Disable ${confirmAction?.label ?? 'this user'}? They will lose access until re-enabled.`}
        confirmLabel={confirmAction?.type === 'delete' ? 'Delete permanently' : confirmAction?.type === 'role' ? 'Change role' : 'Disable'}
      />

      {/* Invite modal */}
      <Modal isOpen={showInvite} onClose={() => setShowInvite(false)} title="Invite staff member">
        <div className="p-6 space-y-4">
          <Input label="Name (optional)" placeholder="e.g. Rahul Sharma" value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="staff@induspos.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            icon={<Mail className="w-4 h-4" />}
            required
          />
          <div>
            <label htmlFor="invite-role" className="block text-xs font-medium text-ink-secondary mb-1.5">Role</label>
            <select
              id="invite-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-edge bg-surface-2 text-sm text-ink-primary focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none transition-colors"
            >
              <option value="WAITER">Waiter</option>
              <option value="KITCHEN">Kitchen</option>
              <option value="CASHIER">Cashier</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowInvite(false)} className="flex-1 border border-edge">Cancel</Button>
            <Button onClick={handleInvite} loading={inviteLoading} className="flex-1" icon={<Send className="w-4 h-4" />}>
              Send invite
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
