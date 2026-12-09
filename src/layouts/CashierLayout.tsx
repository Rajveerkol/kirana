import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Home,
  Lock,
  LogOut,
  Menu,
  Moon,
  Receipt,
  RotateCcw,
  ScanBarcode,
  ShoppingBag,
  Sun,
  Vault,
  WifiOff,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { useUIStore } from '@/store/useUIStore';
import { useCartStore } from '@/store/useCartStore';
import { BottomSheet } from '@/design/components/BottomSheet';
import { Badge } from '@/design/components/Badge';
import { pageTransitionVariants, SPRING_SNAPPY } from '@/design/animations';
import { cn } from '@/domain/cn';

const primaryTabs = [
  { to: '/cashier/home', label: 'Home', icon: Home },
  { to: '/cashier/billing', label: 'Billing', icon: ShoppingBag },
  { to: '/cashier/khata', label: 'Khata', icon: BookOpen },
  { to: '/cashier/bills', label: 'Bills', icon: Receipt },
] as const;

const moreLinks = [
  { to: '/cashier/returns', label: 'Returns & Refunds', desc: 'Full & item-level bill refunds', icon: RotateCcw },
  { to: '/cashier/cash-drawer', label: 'Cash Drawer', desc: 'Denominations & shift tally', icon: Vault },
  { to: '/cashier/reports', label: 'Cashier Reports', desc: 'Daily sales & mode breakdown', icon: BarChart3 },
  { to: '/cashier/billing?scan=1', label: 'Barcode Scanner', desc: 'Camera & USB barcode lookup', icon: ScanBarcode },
] as const;

export function CashierLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, lock, logout } = useAuthStore();
  const { resolved, toggleTheme } = useThemeStore();
  const isOnline = useUIStore((s) => s.isOnline);
  const cartCount = useCartStore((s) => s.items.length);
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []);

  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const isMoreRoute = moreLinks.some((l) => location.pathname.startsWith(l.to.split('?')[0]));

  return (
    <div className="min-h-dvh bg-[var(--bg-app)] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-200 shrink-0 sticky top-0 h-dvh',
          sidebarCollapsed ? 'w-20' : 'w-64',
        )}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-[var(--text-primary)] truncate">
                {storeProfile?.storeName ?? 'KIRANA OS'}
              </p>
              <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                CASHIER WORKSPACE
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="h-9 w-9 rounded-xl border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {[...primaryTabs, ...moreLinks.slice(0, 3)].map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors min-h-[44px]',
                  active
                    ? 'bg-indigo-600 text-white shadow-[var(--shadow-glow-indigo)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  sidebarCollapsed && 'justify-center px-2',
                )}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {!sidebarCollapsed && item.to === '/cashier/billing' && cartCount > 0 && (
                  <span className="ml-auto rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                    {cartCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-1.5">
          {!sidebarCollapsed && (
            <div className="px-3 py-1.5 text-xs">
              <p className="font-semibold text-[var(--text-primary)] truncate">{session?.displayName}</p>
              <p className="text-[var(--text-muted)]">Cashier Shift Active</p>
            </div>
          )}
          <div className={cn('flex gap-1.5', sidebarCollapsed && 'flex-col')}>
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle Theme"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-subtle)] flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={lock}
              title="Lock Screen"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-subtle)] flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Lock className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign Out"
              className="flex-1 min-h-[40px] rounded-xl border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-red-500/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Mobile Header */}
        <header className="sticky top-0 z-30 glass-surface border-b border-[var(--border-subtle)] px-3.5 sm:px-6 pt-[max(0.625rem,var(--safe-top))] pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center text-white font-black text-sm shrink-0">
              K
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                  {storeProfile?.storeName ?? 'KIRANA OS'}
                </span>
                {storeProfile?.isDemoMode && (
                  <Badge tone="warning" className="text-[10px]">
                    DEMO
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Cashier • {session?.displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <Badge tone="neutral" icon={<WifiOff className="h-3 w-3" />}>
                Offline
              </Badge>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="md:hidden min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              {resolved === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>
            <button
              type="button"
              onClick={lock}
              aria-label="Lock workspace"
              className="md:hidden min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Lock className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Animated Page Container */}
        <main className="flex-1 min-w-0 px-3.5 sm:px-6 py-4 pb-[calc(var(--nav-height)+1.25rem+var(--safe-bottom))] md:pb-8 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              variants={pageTransitionVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation (Exactly 5 Tabs: Home, Billing, Khata, Bills, More) */}
      <nav
        aria-label="Cashier Bottom Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 glass-surface border-t border-[var(--border-subtle)] px-2 pt-1.5 pb-[max(0.45rem,var(--safe-bottom))] grid grid-cols-5 gap-1"
      >
        {primaryTabs.map((tab) => {
          const Icon = tab.icon;
          const active = location.pathname === tab.to;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={cn(
                'relative flex flex-col items-center justify-center min-h-[50px] rounded-xl text-[11px] font-semibold transition-colors',
                active ? 'text-indigo-600 dark:text-indigo-400' : 'text-[var(--text-muted)]',
              )}
            >
              {active && (
                <motion.span
                  layoutId="cashier-bottom-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-x-2 top-0.5 bottom-0.5 rounded-xl bg-indigo-500/10 -z-10"
                />
              )}
              <div className="relative">
                <Icon className="h-5 w-5" />
                {tab.to === '/cashier/billing' && cartCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                    {cartCount}
                  </span>
                )}
              </div>
              <span className="mt-0.5">{tab.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            'relative flex flex-col items-center justify-center min-h-[50px] rounded-xl text-[11px] font-semibold cursor-pointer',
            isMoreRoute ? 'text-indigo-600 dark:text-indigo-400' : 'text-[var(--text-muted)]',
          )}
        >
          <Menu className="h-5 w-5" />
          <span className="mt-0.5">More</span>
        </button>
      </nav>

      {/* Cashier More Sheet */}
      <BottomSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Cashier Modules"
        subtitle="Additional counter operations & session controls"
      >
        <div className="space-y-2.5">
          {moreLinks.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  navigate(item.to);
                }}
                className="w-full flex items-center gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 text-left hover:border-indigo-500/40 transition-colors cursor-pointer"
              >
                <div className="h-10 w-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[var(--text-primary)]">{item.label}</p>
                  <p className="text-xs text-[var(--text-muted)]">{item.desc}</p>
                </div>
              </button>
            );
          })}

          <div className="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                lock();
              }}
              className="min-h-[46px] rounded-2xl border border-[var(--border-strong)] flex items-center justify-center gap-2 text-sm font-semibold text-[var(--text-primary)]"
            >
              <Lock className="h-4 w-4" />
              Lock Screen
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                void logout();
              }}
              className="min-h-[46px] rounded-2xl bg-red-600/10 border border-red-500/25 flex items-center justify-center gap-2 text-sm font-semibold text-red-600 dark:text-red-400"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
