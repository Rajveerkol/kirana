import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  Boxes,
  Delete,
  KeyRound,
  Moon,
  RotateCcw,
  ShoppingCart,
  Sun,
} from 'lucide-react';
import { db } from '@/db/database';
import type { WorkspaceRole } from '@/db/schema';
import { initializeCleanStore } from '@/db/seed';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { toast } from '@/store/useUIStore';
import { Button } from '@/design/components/Button';
import { Card } from '@/design/components/Card';
import { Badge } from '@/design/components/Badge';
import { SPRING_SNAPPY } from '@/design/animations';
import { cn } from '@/domain/cn';

export function LoginScreen() {
  const login = useAuthStore((s) => s.login);
  const setInitialized = useAuthStore((s) => s.setInitialized);
  const { resolved, toggleTheme } = useThemeStore();

  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []);
  const users = useLiveQuery(() => db.users.where('isActive').equals(1).toArray(), []);
  const allUsers = useLiveQuery(() => db.users.toArray(), []);

  const [selectedRole, setSelectedRole] = useState<WorkspaceRole>('CASHIER');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const activeUsersForRole = (users?.length ? users : allUsers ?? []).filter(
    (u) => u.isActive && u.role === selectedRole,
  );

  useEffect(() => {
    if (activeUsersForRole.length > 0 && !activeUsersForRole.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(activeUsersForRole[0].id);
    }
  }, [activeUsersForRole, selectedUserId]);

  const handleDigit = (d: string) => {
    if (pin.length >= 6) return;
    setErrorMsg('');
    setPin((prev) => prev + d);
  };

  const handleBackspace = () => {
    setErrorMsg('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedUserId) {
      setErrorMsg('No active user configured for this workspace.');
      return;
    }
    if (pin.length < 4) {
      setErrorMsg('Enter at least 4-digit PIN.');
      setShakeKey((k) => k + 1);
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(selectedUserId, pin, selectedRole);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Authentication failed.');
        setPin('');
        setShakeKey((k) => k + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetToSetup = async () => {
    if (
      !window.confirm(
        'Clear Demo Store and return to Store Setup? This removes all demo records cleanly.',
      )
    ) {
      return;
    }
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    setInitialized(false);
    toast.info('Demo Data Cleared', 'Configure your live store cleanly.');
  };

  // Suppress unused import warning while keeping clean reference available
  void initializeCleanStore;

  return (
    <div className="min-h-dvh bg-[var(--bg-app)] flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-md w-full mx-auto flex items-center justify-between pt-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-700 to-blue-600 flex items-center justify-center text-white font-black text-base shadow-[var(--shadow-glow-indigo)] shrink-0">
            K
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--text-primary)] truncate">
              {storeProfile?.storeName ?? 'KIRANA OS'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {storeProfile?.city ? `${storeProfile.city} • Offline Ready` : 'Offline POS'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {storeProfile?.isDemoMode && <Badge tone="warning">DEMO MODE</Badge>}
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {resolved === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </Button>
        </div>
      </header>

      <main className="max-w-md w-full mx-auto my-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          <Card elevated className="space-y-5">
            <div className="text-center space-y-1">
              <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                Select Workspace
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Choose Cashier or Stock Manager to unlock
              </p>
            </div>

            {/* Two-Workspace Animated Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--bg-subtle)] p-1.5 border border-[var(--border-subtle)]">
              {(
                [
                  {
                    role: 'CASHIER' as WorkspaceRole,
                    label: 'Cashier',
                    icon: ShoppingCart,
                  },
                  {
                    role: 'STOCK_MANAGER' as WorkspaceRole,
                    label: 'Stock Manager',
                    icon: Boxes,
                  },
                ] as const
              ).map(({ role, label, icon: Icon }) => {
                const active = selectedRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      setSelectedRole(role);
                      setPin('');
                      setErrorMsg('');
                    }}
                    className={cn(
                      'relative z-10 min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer',
                      active
                        ? 'text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="login-role-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 shadow-[var(--shadow-glow-indigo)]"
                      />
                    )}
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Staff Selector */}
            {activeUsersForRole.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="login-account-select"
                  className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Staff Account
                </label>
                <select
                  id="login-account-select"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 text-sm font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {activeUsersForRole.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} (@{u.username})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* PIN Display Dots */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div key={shakeKey} className={cn('space-y-2', errorMsg && 'animate-shake')}>
                <div className="flex items-center justify-center gap-3 py-2">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const filled = idx < pin.length;
                    const visibleSlot = idx < 4 || filled;
                    if (!visibleSlot) return null;
                    return (
                      <motion.div
                        key={idx}
                        animate={{ scale: filled ? 1.15 : 1 }}
                        transition={SPRING_SNAPPY}
                        className={cn(
                          'h-3.5 w-3.5 rounded-full border-2 transition-colors',
                          filled
                            ? 'bg-indigo-600 border-indigo-600'
                            : 'border-[var(--border-strong)] bg-transparent',
                        )}
                      />
                    );
                  })}
                </div>
                <input
                  type="password"
                  inputMode="numeric"
                  aria-label="Enter PIN"
                  placeholder="Tap keypad or type PIN"
                  value={pin}
                  onChange={(e) => {
                    setErrorMsg('');
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  }}
                  className="w-full text-center text-sm font-semibold tracking-widest bg-transparent text-[var(--text-secondary)] focus:outline-none placeholder:text-[var(--text-muted)] placeholder:tracking-normal"
                />
                {errorMsg && (
                  <p className="text-center text-xs font-semibold text-red-500">{errorMsg}</p>
                )}
              </div>

              {/* Tactile Mobile PIN Keypad */}
              <div className="grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <motion.button
                    key={digit}
                    type="button"
                    whileTap={{ scale: 0.93 }}
                    onClick={() => handleDigit(digit)}
                    className="min-h-[52px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-lg font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer select-none tabular-nums"
                  >
                    {digit}
                  </motion.button>
                ))}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  onClick={() => setPin('')}
                  className="min-h-[52px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-bold text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer select-none"
                >
                  CLEAR
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  onClick={() => handleDigit('0')}
                  className="min-h-[52px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-lg font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer select-none tabular-nums"
                >
                  0
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="min-h-[52px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer select-none"
                >
                  <Delete className="h-5 w-5" />
                </motion.button>
              </div>

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                leftIcon={<KeyRound className="h-4 w-4" />}
                className="w-full"
              >
                Unlock {selectedRole === 'CASHIER' ? 'Cashier POS' : 'Stock Manager'}
              </Button>
            </form>

            {storeProfile?.isDemoMode && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-amber-700 dark:text-amber-300">
                    Demo PINs: Cashier 1234 • Manager 5678
                  </p>
                  <p className="text-[var(--text-muted)]">
                    Switch cleanly to your live store anytime
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetToSetup}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  Live Setup
                </Button>
              </div>
            )}
          </Card>
        </motion.div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-[11px] text-[var(--text-muted)] pb-2">
        Offline local database • Only Cashier &amp; Stock Manager workspaces
      </footer>
    </div>
  );
}
