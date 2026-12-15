import { useState, useRef, useEffect } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useBranchStore } from '../../store/useBranchStore';
import api from '../../lib/api';
import { motion, AnimatePresence } from 'framer-motion';

export default function BranchSelector() {
  const user = useAuthStore((s) => s.user);
  const { availableBranches, setAvailableBranches, selectedBranchId, setSelectedBranchId } = useBranchStore();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Admins can access every branch. When they open a non-admin console without
  // having visited the admin console first, load the full branch list so their
  // actions target a concrete branch instead of failing with BRANCH_REQUIRED.
  useEffect(() => {
    if (!user) return;
    if (user.role === 'ADMIN') {
      if (availableBranches.length > 0) return;
      let cancelled = false;
      api.get('/branches')
        .then(({ data }) => {
          if (cancelled || !Array.isArray(data)) return;
          setAvailableBranches(data);
          if (!selectedBranchId && data.length > 0) setSelectedBranchId(data[0].id);
        })
        .catch(() => {});
      return () => { cancelled = true; };
    }
    // For non-admin users, populate branches from the login payload.
    if (user.branches && user.branches.length > 0) {
      setAvailableBranches(user.branches);
      if (!selectedBranchId || !user.branches.find(b => b.id === selectedBranchId)) {
        setSelectedBranchId(user.branches[0].id);
      }
    }
  }, [user, availableBranches.length, setAvailableBranches, selectedBranchId, setSelectedBranchId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  if (!user || user.role === 'ADMIN' || !user.branches || user.branches.length <= 1) {
    return null; // Admin has their own selector, single-branch users don't need one
  }

  const selectedBranch = availableBranches.find(b => b.id === selectedBranchId);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label="Select branch"
        className="flex items-center gap-2 min-h-[40px] px-3 bg-surface-2 hover:bg-surface-3 rounded-lg transition-colors border border-edge"
      >
        <MapPin className="w-4 h-4 text-brand" aria-hidden="true" />
        <span className="text-sm font-medium text-ink-primary max-w-[130px] truncate">
          {selectedBranch?.name || 'Select branch'}
        </span>
        <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="branch-dropdown"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            className="absolute top-full right-0 mt-2 w-52 bg-surface-1 shadow-soft-xl border border-edge rounded-xl z-50 overflow-hidden"
            role="listbox"
            aria-label="Branches"
          >
            <div className="max-h-64 overflow-y-auto w-full p-1 scrollbar-none">
              {availableBranches.map(branch => {
                const selected = selectedBranchId === branch.id;
                return (
                  <button
                    key={branch.id}
                    onClick={() => {
                      setSelectedBranchId(branch.id);
                      setIsOpen(false);
                    }}
                    role="option"
                    aria-selected={selected}
                    className={`w-full text-left px-3 py-2.5 text-sm rounded-lg transition-colors ${
                      selected
                        ? 'bg-brand-pale text-brand font-medium'
                        : 'text-ink-secondary hover:bg-surface-2 hover:text-ink-primary'
                    }`}
                  >
                    {branch.name}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
