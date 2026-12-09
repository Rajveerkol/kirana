import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeState {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  applyToDocument: () => void;
}

const STORAGE_KEY = 'kirana_os_theme';

function resolveMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }
  return mode;
}

function getInitialMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  return 'light'; // Default theme: Premium light theme
}

export const useThemeStore = create<ThemeState>((set, get) => {
  const initialMode = getInitialMode();
  const initialResolved = resolveMode(initialMode);

  const applyClass = (resolved: 'light' | 'dark') => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'dark' ? '#080c14' : '#0f172a');
    }
  };

  return {
    mode: initialMode,
    resolved: initialResolved,
    setTheme: (mode) => {
      const resolved = resolveMode(mode);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, mode);
      }
      applyClass(resolved);
      set({ mode, resolved });
    },
    toggleTheme: () => {
      const next: ThemeMode = get().resolved === 'dark' ? 'light' : 'dark';
      get().setTheme(next);
    },
    applyToDocument: () => {
      applyClass(get().resolved);
    },
  };
});
