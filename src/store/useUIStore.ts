import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  type: ToastType;
  durationMs?: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface UIState {
  toasts: ToastItem[];
  isOnline: boolean;
  deferredInstallPrompt: BeforeInstallPromptEvent | null;
  pwaNeedRefresh: boolean;
  updateSwCallback: (() => Promise<void>) | null;
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  setOnline: (online: boolean) => void;
  setInstallPrompt: (event: BeforeInstallPromptEvent | null) => void;
  setPwaUpdateAvailable: (needRefresh: boolean, cb: (() => Promise<void>) | null) => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  toasts: [],
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  deferredInstallPrompt: null,
  pwaNeedRefresh: false,
  updateSwCallback: null,
  pushToast: (toast) => {
    const id = uuidv4();
    const duration = toast.durationMs ?? 3600;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
    if (duration > 0) {
      setTimeout(() => {
        get().dismissToast(id);
      }, duration);
    }
    return id;
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
  setOnline: (isOnline) => set({ isOnline }),
  setInstallPrompt: (deferredInstallPrompt) => set({ deferredInstallPrompt }),
  setPwaUpdateAvailable: (pwaNeedRefresh, updateSwCallback) =>
    set({ pwaNeedRefresh, updateSwCallback }),
}));

export const toast = {
  success: (title: string, description?: string) =>
    useUIStore.getState().pushToast({ title, description, type: 'success' }),
  error: (title: string, description?: string) =>
    useUIStore.getState().pushToast({ title, description, type: 'error', durationMs: 4800 }),
  warning: (title: string, description?: string) =>
    useUIStore.getState().pushToast({ title, description, type: 'warning', durationMs: 4200 }),
  info: (title: string, description?: string) =>
    useUIStore.getState().pushToast({ title, description, type: 'info' }),
};
