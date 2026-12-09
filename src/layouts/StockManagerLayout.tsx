import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  Home,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  ReceiptIndianRupee,
  Settings,
  Sun,
  Truck,
  WifiOff,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { useUIStore } from '@/store/useUIStore';
import { BottomSheet } from '@/design/components/BottomSheet';
import { Badge } from '@/design/components/Badge';
import { pageTransitionVariants, SPRING_SNAPPY } from '@/design/animations';
import { cn } from '@/domain/cn';

const primaryTabs = [
  { to: '/stock-manager/home', label: 'Home', icon: Home },
  { to: '/stock-manager/products', label: 'Products', icon: Package },
  { to: '/stock-manager/inventory', label: 'Inventory', icon: Boxes },
  { to: '/stock-manager/purchases', label: 'Purchases', icon: Truck },
] as const;

const moreLinks = [
  {
    to: '/stock-manager/expenses',
    label: 'Expenses',
    desc: '8 categories, audit edits & exports',
    icon: ReceiptIndianRupee,
  },
  {
    to: '/stock-manager/reports',
    label: 'Sales & Stock Reports',
    desc: 'Profit, GST/GSTR-1, dead stock & exports',
    icon: BarChart3,
  },
  {
    to: '/stock-manager/settings',
    label: 'Settings & Staff',
    desc: 'Store profile, GST, permissions, hardware & logs',
    icon: Settings,
  },
  {
    to: '/stock-manager/backup',
    label: 'Backup & Restore',
    desc: 'JSON export, validation & recovery',
    icon: DatabaseBackup,
  },
] as const;

export function StockManagerLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, lock, logout } = useAuthStore();
  const { resolved, toggleTheme } = useThemeStore();
  const isOnline = useUIStore((s) => s.isOnline);
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []);
  const unreadNotifs = useLiveQuery(
    () => db.notifications.filter((n) => !n.isRead).count(),
    [],
  );

  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const isMoreRoute = moreLinks.some((l) => location.pathname.startsWith(l.to));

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
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                STOCK MANAGER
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
          {[...primaryTabs, ...moreLinks].map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors min-h-[44px]',
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  sidebarCollapsed && 'justify-center px-2',
                )}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-1.5">
          {!sidebarCollapsed && (
            <div className="px-3 py-1.5 text-xs">
              <p className="font-semibold text-[var(--text-primary)] truncate">{session?.displayName}</p>
              <p className="text-[var(--text-muted)]">Stock &amp; Config Access</p>
            </div>
          )}
          <div className={cn('flex gap-1.5', sidebarCollapsed && 'flex-col')}>
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle Theme"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={lock}
              title="Lock Session"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Lock className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign Out"
              className="flex-1 min-h-[40px] rounded-xl border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 glass-surface border-b border-[var(--border-subtle)] px-3.5 sm:px-6 pt-[max(0.625rem,var(--safe-top))] pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden h-8 w-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white font-black text-sm shrink-0">
              S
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
                Stock Manager • {session?.displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <Badge tone="neutral" icon={<WifiOff className="h-3 w-3" />}>
                Offline
              </Badge>
            )}
            {(unreadNotifs ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => navigate('/stock-manager/settings?tab=notifications')}
                className="cursor-pointer"
              >
                <Badge tone="warning" pulse>
                  {unreadNotifs} Alerts
                </Badge>
              </button>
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
              aria-label="Lock session"
              className="md:hidden min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Lock className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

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

      {/* Mobile Bottom Navigation (Exactly 5 Tabs: Home, Products, Inventory, Purchases, More) */}
      <nav
        aria-label="Stock Manager Bottom Navigation"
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
                active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]',
              )}
            >
              {active && (
                <motion.span
                  layoutId="manager-bottom-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-x-2 top-0.5 bottom-0.5 rounded-xl bg-emerald-500/12 -z-10"
                />
              )}
              <Icon className="h-5 w-5" />
              <span className="mt-0.5">{tab.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            'relative flex flex-col items-center justify-center min-h-[50px] rounded-xl text-[11px] font-semibold cursor-pointer',
            isMoreRoute ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]',
          )}
        >
          <Menu className="h-5 w-5" />
          <span className="mt-0.5">More</span>
        </button>
      </nav>

      {/* Stock Manager More Sheet */}
      <BottomSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Store Management"
        subtitle="Operations, GST analytics, settings & backup"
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
                className="w-full flex items-center gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 text-left hover:border-emerald-500/40 transition-colors cursor-pointer"
              >
                <div className="h-10 w-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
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
