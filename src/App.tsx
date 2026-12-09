import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, RefreshCw } from 'lucide-react';
import { db, isStoreInitialized } from '@/db/database';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { useUIStore } from '@/store/useUIStore';
import { ToastViewport } from '@/design/components/Toast';
import { Button } from '@/design/components/Button';
import { Skeleton } from '@/design/components/Skeleton';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { OnboardingScreen } from '@/pages/auth/OnboardingScreen';
import { LoginScreen } from '@/pages/auth/LoginScreen';
import { LockScreen } from '@/pages/auth/LockScreen';
import { CashierLayout } from '@/layouts/CashierLayout';
import { StockManagerLayout } from '@/layouts/StockManagerLayout';

const loadCashierDashboard = () =>
  import('@/pages/cashier/CashierDashboard').then((m) => ({ default: m.CashierDashboard }));
const loadPosBillingPage = () =>
  import('@/pages/cashier/PosBillingPage').then((m) => ({ default: m.PosBillingPage }));
const loadKhataPage = () =>
  import('@/pages/cashier/KhataPage').then((m) => ({ default: m.KhataPage }));
const loadBillsPage = () =>
  import('@/pages/cashier/BillsPage').then((m) => ({ default: m.BillsPage }));
const loadReturnsPage = () =>
  import('@/pages/cashier/ReturnsPage').then((m) => ({ default: m.ReturnsPage }));
const loadCashDrawerPage = () =>
  import('@/pages/cashier/CashDrawerPage').then((m) => ({ default: m.CashDrawerPage }));
const loadCashierReportsPage = () =>
  import('@/pages/cashier/CashierReportsPage').then((m) => ({ default: m.CashierReportsPage }));

const loadStockDashboard = () =>
  import('@/pages/stock-manager/StockDashboard').then((m) => ({ default: m.StockDashboard }));
const loadProductsPage = () =>
  import('@/pages/stock-manager/ProductsPage').then((m) => ({ default: m.ProductsPage }));
const loadInventoryPage = () =>
  import('@/pages/stock-manager/InventoryPage').then((m) => ({ default: m.InventoryPage }));
const loadPurchasesPage = () =>
  import('@/pages/stock-manager/PurchasesPage').then((m) => ({ default: m.PurchasesPage }));
const loadExpensesPage = () =>
  import('@/pages/stock-manager/ExpensesPage').then((m) => ({ default: m.ExpensesPage }));
const loadReportsPage = () =>
  import('@/pages/stock-manager/ReportsPage').then((m) => ({ default: m.ReportsPage }));
const loadSettingsPage = () =>
  import('@/pages/stock-manager/SettingsPage').then((m) => ({ default: m.SettingsPage }));
const loadBackupPage = () =>
  import('@/pages/stock-manager/BackupPage').then((m) => ({ default: m.BackupPage }));

const CashierDashboard = lazy(loadCashierDashboard);
const PosBillingPage = lazy(loadPosBillingPage);
const KhataPage = lazy(loadKhataPage);
const BillsPage = lazy(loadBillsPage);
const ReturnsPage = lazy(loadReturnsPage);
const CashDrawerPage = lazy(loadCashDrawerPage);
const CashierReportsPage = lazy(loadCashierReportsPage);

const StockDashboard = lazy(loadStockDashboard);
const ProductsPage = lazy(loadProductsPage);
const InventoryPage = lazy(loadInventoryPage);
const PurchasesPage = lazy(loadPurchasesPage);
const ExpensesPage = lazy(loadExpensesPage);
const ReportsPage = lazy(loadReportsPage);
const SettingsPage = lazy(loadSettingsPage);
const BackupPage = lazy(loadBackupPage);

function PageLoadingFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-28 w-full rounded-3xl" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

function AppShell() {
  const session = useAuthStore((s) => s.session);
  const isLocked = useAuthStore((s) => s.isLocked);
  const initialized = useAuthStore((s) => s.initialized);
  const setInitialized = useAuthStore((s) => s.setInitialized);
  const touchActivity = useAuthStore((s) => s.touchActivity);
  const lock = useAuthStore((s) => s.lock);

  const applyTheme = useThemeStore((s) => s.applyToDocument);
  const setOnline = useUIStore((s) => s.setOnline);
  const setInstallPrompt = useUIStore((s) => s.setInstallPrompt);
  const deferredInstallPrompt = useUIStore((s) => s.deferredInstallPrompt);
  const pwaNeedRefresh = useUIStore((s) => s.pwaNeedRefresh);
  const updateSwCallback = useUIStore((s) => s.updateSwCallback);

  const appSettings = useLiveQuery(() => db.settings.where('key').equals('app_settings').first(), []);

  useEffect(() => {
    applyTheme();
  }, [applyTheme]);

  useEffect(() => {
    void isStoreInitialized().then(setInitialized);
  }, [setInitialized]);

  // Preload active workspace routes quietly right after login so tab taps are instantaneous
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      if (session.role === 'CASHIER') {
        void Promise.all([
          loadPosBillingPage(),
          loadKhataPage(),
          loadBillsPage(),
          loadReturnsPage(),
          loadCashDrawerPage(),
          loadCashierReportsPage(),
        ]);
      } else {
        void Promise.all([
          loadProductsPage(),
          loadInventoryPage(),
          loadPurchasesPage(),
          loadExpensesPage(),
          loadReportsPage(),
          loadSettingsPage(),
          loadBackupPage(),
        ]);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [session?.role]);

  // Network online/offline & PWA install listeners
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as Parameters<typeof setInstallPrompt>[0]);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [setOnline, setInstallPrompt]);

  // Auto-lock inactivity timer (never subscribes to lastActivityAt so taps don't re-render AppShell)
  useEffect(() => {
    if (!session || isLocked) return;
    const autoLockMs = (appSettings?.autoLockMinutes ?? 10) * 60_000;

    const activityHandler = () => touchActivity();
    window.addEventListener('pointerdown', activityHandler, { passive: true });
    window.addEventListener('keydown', activityHandler, { passive: true });

    const interval = window.setInterval(() => {
      if (Date.now() - useAuthStore.getState().lastActivityAt >= autoLockMs) {
        lock();
      }
    }, 15_000);

    return () => {
      window.removeEventListener('pointerdown', activityHandler);
      window.removeEventListener('keydown', activityHandler);
      window.clearInterval(interval);
    };
  }, [session, isLocked, appSettings?.autoLockMinutes, touchActivity, lock]);

  if (initialized === null) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-app)]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-600 flex items-center justify-center text-white font-black text-xl animate-pulse">
            K
          </div>
          <span className="text-xs font-semibold text-[var(--text-muted)]">
            Opening KIRANA OS local database...
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <ToastViewport />

      {/* PWA Install / Update floating banner */}
      {(pwaNeedRefresh || deferredInstallPrompt) && (
        <div className="fixed bottom-[calc(var(--nav-height)+4.5rem)] md:bottom-4 right-4 z-40 flex gap-2">
          {pwaNeedRefresh && updateSwCallback && (
            <Button
              size="sm"
              onClick={() => void updateSwCallback()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Update Available
            </Button>
          )}
          {deferredInstallPrompt && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void deferredInstallPrompt.prompt();
                setInstallPrompt(null);
              }}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              Install App
            </Button>
          )}
        </div>
      )}

      {!initialized ? (
        <OnboardingScreen />
      ) : !session ? (
        <LoginScreen />
      ) : session.role === 'CASHIER' ? (
        <CashierLayout>
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              <Route path="/cashier/home" element={<CashierDashboard />} />
              <Route path="/cashier/billing" element={<PosBillingPage />} />
              <Route path="/cashier/khata" element={<KhataPage />} />
              <Route path="/cashier/bills" element={<BillsPage />} />
              <Route path="/cashier/returns" element={<ReturnsPage />} />
              <Route path="/cashier/cash-drawer" element={<CashDrawerPage />} />
              <Route path="/cashier/reports" element={<CashierReportsPage />} />
              <Route path="*" element={<Navigate to="/cashier/home" replace />} />
            </Routes>
          </Suspense>
        </CashierLayout>
      ) : (
        <StockManagerLayout>
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              <Route path="/stock-manager/home" element={<StockDashboard />} />
              <Route path="/stock-manager/products" element={<ProductsPage />} />
              <Route path="/stock-manager/inventory" element={<InventoryPage />} />
              <Route path="/stock-manager/purchases" element={<PurchasesPage />} />
              <Route path="/stock-manager/expenses" element={<ExpensesPage />} />
              <Route path="/stock-manager/reports" element={<ReportsPage />} />
              <Route path="/stock-manager/settings" element={<SettingsPage />} />
              <Route path="/stock-manager/backup" element={<BackupPage />} />
              <Route path="*" element={<Navigate to="/stock-manager/home" replace />} />
            </Routes>
          </Suspense>
        </StockManagerLayout>
      )}

      <AnimatePresence>{session && isLocked && <LockScreen />}</AnimatePresence>
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
