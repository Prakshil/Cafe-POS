import { create } from 'zustand';
import api from '../lib/api';
import { useBranchStore } from './useBranchStore';
import type { User } from '../types';

/**
 * Non-admin users can only see branches they are a member of. The admin-only
 * /api/branches endpoint must not be called for them, so seed the branch store
 * from the branches included in the login / me payload.
 */
function syncBranchesForUser(user: User | null) {
  if (!user || user.role === 'ADMIN') return;
  const branches = user.branches ?? [];
  const branchStore = useBranchStore.getState();
  branchStore.setAvailableBranches(branches);
  if (branches.length === 0) {
    branchStore.setSelectedBranchId(null);
    return;
  }
  if (!branchStore.selectedBranchId || !branches.some((b) => b.id === branchStore.selectedBranchId)) {
    branchStore.setSelectedBranchId(branches[0].id);
  }
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  setUser: (user: User) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (email: string, password: string) => {
    const { data } = await api.post('/auth/login', { email, password });
    sessionStorage.setItem('accessToken', data.accessToken);
    syncBranchesForUser(data.user);
    set({ user: data.user, isAuthenticated: true });
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Logout is best-effort: clear local state even if the network call fails.
    }
    sessionStorage.removeItem('accessToken');
    useBranchStore.getState().clearBranchStore();
    set({ user: null, isAuthenticated: false });
  },

  checkAuth: async () => {
    try {
      const token = sessionStorage.getItem('accessToken');
      if (!token) {
        // Try refresh
        const { data } = await api.post('/auth/refresh');
        sessionStorage.setItem('accessToken', data.accessToken);
        syncBranchesForUser(data.user);
        set({ user: data.user, isAuthenticated: true, isLoading: false });
        return;
      }
      const { data } = await api.get('/auth/me');
      syncBranchesForUser(data);
      set({ user: data, isAuthenticated: true, isLoading: false });
    } catch {
      sessionStorage.removeItem('accessToken');
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },

  setUser: (user: User) => {
    syncBranchesForUser(user);
    set({ user, isAuthenticated: true });
  },
}));
