import { useEffect } from 'react';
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
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { OnboardingScreen } from '@/pages/auth/OnboardingScreen';
import { LoginScreen } from '@/pages/auth/LoginScreen';
import { LockScreen } from '@/pages/auth/LockScreen';
import { CashierLayout } from '@/layouts/CashierLayout';
import { StockManagerLayout } from '@/layouts/StockManagerLayout';
import { CashierDashboard } from '@/pages/cashier/CashierDashboard';
import { PosBillingPage } from '@/pages/cashier/PosBillingPage';
import { KhataPage } from '@/pages/cashier/KhataPage';
import { BillsPage } from '@/pages/cashier/BillsPage';
import { ReturnsPage } from '@/pages/cashier/ReturnsPage';
import { CashDrawerPage } from '@/pages/cashier/CashDrawerPage';
import { CashierReportsPage } from '@/pages/cashier/CashierReportsPage';
import { StockDashboard } from '@/pages/stock-manager/StockDashboard';
import { ProductsPage } from '@/pages/stock-manager/ProductsPage';
import { InventoryPage } from '@/pages/stock-manager/InventoryPage';
import { PurchasesPage } from '@/pages/stock-manager/PurchasesPage';
import { ExpensesPage } from '@/pages/stock-manager/ExpensesPage';
import { ReportsPage } from '@/pages/stock-manager/ReportsPage';
import { SettingsPage } from '@/pages/stock-manager/SettingsPage';
import { BackupPage } from '@/pages/stock-manager/BackupPage';

function AppShell() {
  const { session, isLocked, initialized, setInitialized, touchActivity, lock, lastActivityAt } =
    useAuthStore();
  const applyTheme = useThemeStore((s) => s.applyToDocument);
  const {
    setOnline,
    setInstallPrompt,
    deferredInstallPrompt,
    pwaNeedRefresh,
    updateSwCallback,
  } = useUIStore();

  const appSettings = useLiveQuery(() => db.settings.where('key').equals('app_settings').first(), []);

  useEffect(() => {
    applyTheme();
  }, [applyTheme]);

  useEffect(() => {
    void isStoreInitialized().then(setInitialized);
  }, [setInitialized]);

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

  // Auto-lock inactivity timer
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
  }, [session, isLocked, appSettings?.autoLockMinutes, touchActivity, lock, lastActivityAt]);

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
        </CashierLayout>
      ) : (
        <StockManagerLayout>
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
