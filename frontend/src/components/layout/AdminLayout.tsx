import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Users, Package, Map, CreditCard,
  Clock, BarChart3, LogOut, ChevronDown, Plus, X, Zap, Trash2, Edit2, Menu
} from 'lucide-react';
import { useEffect, useState, useRef } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useBranchStore } from '../../store/useBranchStore';
import type { Branch } from '../../types';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import { useSSE } from '../../hooks/useSSE';
import { useToastStore } from '../../store/useToastStore';
import { Modal } from '../ui/Modal';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';

const navItems = [
  { to: '/admin', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/admin/staff', icon: Users, label: 'Staff' },
  { to: '/admin/products', icon: Package, label: 'Products' },
  { to: '/admin/floors', icon: Map, label: 'Floors & tables' },
  { to: '/admin/payment-config', icon: CreditCard, label: 'Payment methods' },
  { to: '/admin/session', icon: Clock, label: 'Session' },
  { to: '/admin/reports', icon: BarChart3, label: 'Reports' },
];

export default function AdminLayout() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);

  const { availableBranches, setAvailableBranches, selectedBranchId, setSelectedBranchId } = useBranchStore();
  const [activeSession, setActiveSession] = useState(false);
  const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [newBranchName, setNewBranchName] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [branchToDelete, setBranchToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deletingBranch, setDeletingBranch] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const fetchBranches = async () => {
      try {
        const { data } = await api.get<Branch[]>('/branches');
        if (!active) return;
        setAvailableBranches(data);
        if (!useBranchStore.getState().selectedBranchId && data.length > 0) {
          setSelectedBranchId(data[0].id);
        }
      } catch (err: unknown) {
        addToast('error', getErrorMessage(err, 'Failed to load branches'));
      }
    };
    fetchBranches();
    return () => {
      active = false;
    };
  }, [setAvailableBranches, setSelectedBranchId, addToast]);

  useSSE({
    onPaymentConfirmed: (payload) => {
      if (payload?.source === 'ONLINE_SELF_ORDER') {
        addToast('success', payload?.message || `Online payment received for order #${payload?.orderNumber || ''}`);
      }
    },
  });

  useEffect(() => {
    const checkSession = async () => {
      if (!selectedBranchId) return;
      try {
        const { data } = await api.get(`/session/active?branchId=${selectedBranchId}`);
        setActiveSession(!!data);
      } catch {
        // A transient failure here should not spam the user; the dashboard shows session state too.
        setActiveSession(false);
      }
    };
    checkSession();
    const interval = setInterval(checkSession, 30000);
    return () => clearInterval(interval);
  }, [selectedBranchId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsBranchDropdownOpen(false);
      }
    };
    if (isBranchDropdownOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isBranchDropdownOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleEditBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch || !newBranchName.trim()) return;
    try {
      const { data } = await api.patch(`/branches/${editingBranch.id}`, { name: newBranchName.trim() });
      setAvailableBranches(availableBranches.map(b => b.id === data.id ? data : b));
      addToast('success', 'Branch renamed');
      setEditingBranch(null);
      setNewBranchName('');
      setIsBranchDropdownOpen(false);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to rename branch'));
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    try {
      const { data } = await api.post('/branches', { name: newBranchName.trim() });
      setAvailableBranches([...availableBranches, data]);
      setSelectedBranchId(data.id);
      addToast('success', 'Branch created');
      setShowAddBranch(false);
      setNewBranchName('');
      setIsBranchDropdownOpen(false);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to create branch'));
    }
  };

  const confirmDeleteBranch = async () => {
    if (!branchToDelete) return;
    setDeletingBranch(true);
    try {
      await api.delete(`/branches/${branchToDelete.id}`);

      const nextBranches = availableBranches.filter((branch) => branch.id !== branchToDelete.id);
      setAvailableBranches(nextBranches);

      if (selectedBranchId === branchToDelete.id) {
        setSelectedBranchId(nextBranches[0]?.id ?? null);
      }

      addToast('success', `Deleted branch: ${branchToDelete.name}`);
      setBranchToDelete(null);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to delete branch'));
    } finally {
      setDeletingBranch(false);
    }
  };

  const selectedBranch = availableBranches.find(b => b.id === selectedBranchId);
  const userInitial = (user?.name || user?.email || 'A')[0].toUpperCase();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
    ${isActive
      ? 'bg-surface-3 text-ink-primary'
      : 'text-ink-muted hover:bg-surface-2 hover:text-ink-secondary'
    }`;

  const sidebarContent = (
    <>
      <div className="px-4 py-4 border-b border-edge">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-ink-primary">Indus POS</p>
            <p className="text-2xs tracking-wide uppercase text-ink-muted font-medium">Admin console</p>
          </div>
        </div>
      </div>

      <div className="px-3 py-3 border-b border-edge relative" ref={dropdownRef}>
        <p className="text-2xs font-semibold tracking-wide uppercase text-ink-muted mb-2 px-1">Current branch</p>
        <button
          onClick={() => setIsBranchDropdownOpen(!isBranchDropdownOpen)}
          aria-expanded={isBranchDropdownOpen}
          aria-haspopup="listbox"
          className="w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 bg-surface-2 hover:bg-surface-3 border border-edge rounded-lg transition-colors text-left"
        >
          <span className="text-sm font-medium text-ink-primary truncate">
            {selectedBranch?.name || 'Select branch…'}
          </span>
          <ChevronDown className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${isBranchDropdownOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        <AnimatePresence>
          {isBranchDropdownOpen && (
            <motion.div
              key="branch-dropdown"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.12 }}
              className="absolute mt-1 left-3 right-3 bg-surface-2 border border-edge rounded-lg z-50 overflow-hidden shadow-soft-xl"
              role="listbox"
              aria-label="Branches"
            >
              <div className="max-h-44 overflow-y-auto p-1">
                {availableBranches.map(branch => {
                  const selected = selectedBranchId === branch.id;
                  return (
                    <div
                      key={branch.id}
                      className={`flex items-center gap-1 rounded-md transition-colors ${
                        selected ? 'bg-brand-pale' : 'hover:bg-surface-3'
                      }`}
                    >
                      <button
                        onClick={() => { setSelectedBranchId(branch.id); setIsBranchDropdownOpen(false); }}
                        className={`flex-1 text-left px-3 py-2 text-sm rounded-md ${
                          selected ? 'text-brand font-medium' : 'text-ink-secondary hover:text-ink-primary'
                        }`}
                        role="option"
                        aria-selected={selected}
                      >
                        {branch.name}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingBranch(branch);
                          setNewBranchName(branch.name);
                        }}
                        className="grid place-items-center w-8 h-8 rounded-md text-ink-muted hover:text-brand hover:bg-surface-3"
                        aria-label={`Rename ${branch.name}`}
                        title="Rename branch"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setBranchToDelete({ id: branch.id, name: branch.name });
                        }}
                        disabled={availableBranches.length <= 1}
                        aria-label={`Delete ${branch.name}`}
                        title={availableBranches.length <= 1 ? 'Cannot delete the last branch' : 'Delete branch'}
                        className="mr-1 grid place-items-center w-8 h-8 rounded-md text-ink-muted hover:text-danger hover:bg-surface-3 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="p-1 border-t border-edge">
                <button
                  onClick={() => { setShowAddBranch(true); setIsBranchDropdownOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-brand hover:bg-brand-pale rounded-md transition-colors"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add new branch</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto" aria-label="Admin">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileNavOpen(false)}
            className={navLinkClass}
          >
            {({ isActive }) => (
              <>
                <item.icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-brand' : 'text-ink-muted group-hover:text-ink-secondary'}`} strokeWidth={2} aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                {item.label === 'Session' && activeSession && (
                  <span className="status-dot active" title="Session active" aria-label="Session active" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-edge">
        <div className="flex items-center gap-3 px-2 py-2 mb-1">
          <div className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center text-brand-fg text-sm font-semibold shrink-0">
            {userInitial}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-ink-primary truncate">{user?.name || user?.email}</p>
            <p className="text-2xs font-medium tracking-wide uppercase text-brand">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2.5 px-2 py-2 w-full min-h-[40px] rounded-lg text-sm font-medium text-ink-muted hover:bg-surface-2 hover:text-danger transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-surface-0">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-brand focus:text-brand-fg focus:font-medium"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-60 flex-col shrink-0 sticky top-0 h-screen z-20 border-r border-edge bg-surface-1">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div key="mobile-drawer" className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 360 }}
              className="relative flex w-64 max-w-[85vw] h-full flex-col bg-surface-1 border-r border-edge"
              aria-label="Admin navigation"
            >
              <button
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="absolute top-3 right-3 grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-3 z-10"
              >
                <X className="w-5 h-5" />
              </button>
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center gap-3 h-14 px-4 bg-surface-1 border-b border-edge">
          <button
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
            className="grid place-items-center w-10 h-10 -ml-2 rounded-lg text-ink-secondary hover:bg-surface-2"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 bg-brand rounded-md flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-brand-fg" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold truncate">Indus POS</span>
          </div>
          <span className="ml-auto text-xs text-ink-muted truncate max-w-[40%]">{selectedBranch?.name}</span>
        </header>

        <main id="main-content" className="flex-1 overflow-auto">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8"
          >
            {selectedBranchId ? <Outlet key={selectedBranchId} /> : (
              <div className="flex flex-col items-center justify-center bg-surface-2 border border-edge rounded-xl p-16 mt-16 text-center">
                <Zap className="w-10 h-10 text-brand mb-4" aria-hidden="true" />
                <p className="text-sm font-medium text-ink-secondary">Select or create a branch to continue.</p>
              </div>
            )}
          </motion.div>
        </main>
      </div>

      <ConfirmModal
        isOpen={Boolean(branchToDelete)}
        onClose={() => setBranchToDelete(null)}
        onConfirm={confirmDeleteBranch}
        loading={deletingBranch}
        title="Delete branch"
        message={`Delete branch "${branchToDelete?.name ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete branch"
      />

      <Modal isOpen={showAddBranch} onClose={() => setShowAddBranch(false)} title="Add new branch">
        <form onSubmit={handleAddBranch} className="p-6">
          <p className="text-sm text-ink-muted mb-5 leading-relaxed">
            Create a new operational branch. It will be available to all selected users.
          </p>
          <Input
            label="Branch name"
            type="text"
            required
            autoFocus
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            placeholder="e.g. Downtown Indus"
          />
          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={() => setShowAddBranch(false)} className="border border-edge">
              Cancel
            </Button>
            <Button type="submit" disabled={!newBranchName.trim()}>
              Create branch
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(editingBranch)} onClose={() => setEditingBranch(null)} title="Rename branch">
        <form onSubmit={handleEditBranch} className="p-6">
          <Input
            label="Branch name"
            type="text"
            required
            autoFocus
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            placeholder="e.g. Downtown Indus"
          />
          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={() => setEditingBranch(null)} className="border border-edge">
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!newBranchName.trim() || newBranchName.trim() === editingBranch?.name}
            >
              Rename branch
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
