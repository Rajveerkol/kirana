import { create } from 'zustand';
import {
  authenticateWithPin,
  logoutSession,
  type AuthSessionUser,
} from '@/services/authService';
import type { PermissionKey, WorkspaceRole } from '@/db/schema';

interface AuthState {
  session: AuthSessionUser | null;
  isLocked: boolean;
  lastActivityAt: number;
  initialized: boolean | null;
  setInitialized: (initialized: boolean) => void;
  login: (userId: string, pin: string, expectedRole: WorkspaceRole) => Promise<{ ok: boolean; error?: string }>;
  unlock: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  lock: () => void;
  logout: () => Promise<void>;
  touchActivity: () => void;
  hasPermission: (permission: PermissionKey) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  isLocked: false,
  lastActivityAt: Date.now(),
  initialized: null,
  setInitialized: (initialized) => set({ initialized }),
  login: async (userId, pin, expectedRole) => {
    const res = await authenticateWithPin({ userId, pin, expectedRole });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    set({
      session: res.session,
      isLocked: false,
      lastActivityAt: Date.now(),
    });
    return { ok: true };
  },
  unlock: async (pin) => {
    const current = get().session;
    if (!current) return { ok: false, error: 'No active session' };
    const res = await authenticateWithPin({
      userId: current.userId,
      pin,
      expectedRole: current.role,
    });
    if (!res.ok) return { ok: false, error: res.error };
    set({
      session: res.session,
      isLocked: false,
      lastActivityAt: Date.now(),
    });
    return { ok: true };
  },
  lock: () => {
    if (get().session) {
      set({ isLocked: true });
    }
  },
  logout: async () => {
    const current = get().session;
    if (current) {
      await logoutSession(current);
    }
    set({ session: null, isLocked: false });
  },
  touchActivity: () => {
    const now = Date.now();
    if (now - get().lastActivityAt >= 5000) {
      set({ lastActivityAt: now });
    }
  },
  hasPermission: (permission) => {
    const session = get().session;
    if (!session) return false;
    return session.permissions.includes(permission);
  },
}));
