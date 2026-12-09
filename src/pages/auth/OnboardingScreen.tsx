import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Database,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Moon,
} from 'lucide-react';
import { Button } from '@/design/components/Button';
import { Card } from '@/design/components/Card';
import { Input } from '@/design/components/Input';
import { initializeCleanStore, initializeDemoStore } from '@/db/seed';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { toast } from '@/store/useUIStore';

export function OnboardingScreen() {
  const setInitialized = useAuthStore((s) => s.setInitialized);
  const { resolved, toggleTheme } = useThemeStore();
  const [mode, setMode] = useState<'choice' | 'setup'>('choice');
  const [loading, setLoading] = useState(false);

  const [storeName, setStoreName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [pincode, setPincode] = useState('');
  const [gstin, setGstin] = useState('');
  const [upiId, setUpiId] = useState('');
  const [cashierName, setCashierName] = useState('Store Cashier');
  const [cashierPin, setCashierPin] = useState('1234');
  const [managerName, setManagerName] = useState('Stock Manager');
  const [managerPin, setManagerPin] = useState('5678');

  const handleLaunchDemo = async () => {
    setLoading(true);
    try {
      await initializeDemoStore();
      setInitialized(true);
      toast.success('Demo Store Ready', 'Cashier PIN: 1234 • Stock Manager PIN: 5678');
    } catch (err) {
      toast.error('Failed to initialize demo store', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleCleanSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim() || !phone.trim() || !address.trim() || !city.trim() || !pincode.trim()) {
      toast.error('Missing required fields', 'Please fill store name, phone, address, city & pincode.');
      return;
    }
    if (!/^\d{4,6}$/.test(cashierPin) || !/^\d{4,6}$/.test(managerPin)) {
      toast.error('Invalid PIN', 'Both Cashier and Stock Manager PINs must be 4–6 digits.');
      return;
    }

    setLoading(true);
    try {
      await initializeCleanStore({
        storeName: storeName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim() || 'India',
        pincode: pincode.trim(),
        gstin: gstin.trim() || undefined,
        upiId: upiId.trim() || undefined,
        cashierName: cashierName.trim() || 'Cashier',
        cashierPin,
        managerName: managerName.trim() || 'Stock Manager',
        managerPin,
      });
      setInitialized(true);
      toast.success('Store Created!', 'Your local IndexedDB store is ready to use offline.');
    } catch (err) {
      toast.error('Setup failed', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-app)] flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between pt-2">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-700 to-blue-600 flex items-center justify-center text-white font-black text-lg shadow-[var(--shadow-glow-indigo)]">
            K
          </div>
          <div>
            <span className="font-extrabold tracking-tight text-lg text-[var(--text-primary)]">
              KIRANA OS
            </span>
            <span className="block text-[11px] font-medium text-[var(--text-muted)]">
              Local-First Mobile Store OS
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle theme"
        >
          {resolved === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>
      </header>

      <main className="max-w-3xl w-full mx-auto my-6">
        {mode === 'choice' ? (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
            className="space-y-5"
          >
            <div className="text-center sm:text-left space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                100% Offline • On-Device IndexedDB
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
                Set up your Kirana store in seconds
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl">
                Fast mobile POS billing, loose-weight inventory, Udhaar Khata, supplier GRN, and GST analytics — stored strictly on this device.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card interactive elevated className="flex flex-col justify-between gap-4 border-indigo-500/25">
                <div className="space-y-2.5">
                  <div className="h-11 w-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-[var(--shadow-glow-indigo)]">
                    <Store className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    Start Fresh Live Store
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    Clean database with zero sample bills. Enter your store details and set separate PINs for Cashier and Stock Manager.
                  </p>
                </div>
                <Button
                  size="lg"
                  onClick={() => setMode('setup')}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  className="w-full"
                >
                  Configure My Store
                </Button>
              </Card>

              <Card interactive className="flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    Explore Demo Store
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    Pre-loaded with 17 Indian Kirana items, loose grains, Khata customers, suppliers & bills. Completely isolated from live mode.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="lg"
                  loading={loading}
                  onClick={handleLaunchDemo}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  className="w-full"
                >
                  Launch Demo Store
                </Button>
              </Card>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-start gap-3">
              <Database className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs text-[var(--text-secondary)] space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">Local Device Storage Notice</p>
                <p>
                  All records stay in this browser&apos;s IndexedDB without cloud sync. Create regular JSON backups from Stock Manager → Backup &amp; Restore.
                </p>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.22 }}
          >
            <Card elevated>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-xl font-bold text-[var(--text-primary)]">Store Setup</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Configure store identity &amp; two-workspace access PINs
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setMode('choice')}>
                  Back
                </Button>
              </div>

              <form onSubmit={handleCleanSetup} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Input
                    label="Store Name *"
                    placeholder="e.g. Balaji Kirana Store"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    required
                  />
                  <Input
                    label="Phone Number *"
                    type="tel"
                    placeholder="98XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                  <Input
                    label="Address *"
                    placeholder="Shop No, Street, Area"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    containerClassName="sm:col-span-2"
                    required
                  />
                  <Input
                    label="City *"
                    placeholder="Pune"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <Input
                      label="State *"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      required
                    />
                    <Input
                      label="Pincode *"
                      placeholder="411001"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="GSTIN (Optional)"
                    placeholder="27AABCU9603R1ZM"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  />
                  <Input
                    label="Store UPI ID (Optional)"
                    placeholder="mystore@okaxis"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                  />
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3">
                    Workspace Credentials (4–6 Digit PINs)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 space-y-2.5">
                      <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        CASHIER WORKSPACE
                      </p>
                      <Input
                        label="Cashier Name"
                        value={cashierName}
                        onChange={(e) => setCashierName(e.target.value)}
                      />
                      <Input
                        label="Cashier PIN *"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={cashierPin}
                        onChange={(e) => setCashierPin(e.target.value.replace(/\D/g, ''))}
                        required
                      />
                    </div>

                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 space-y-2.5">
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        STOCK MANAGER WORKSPACE
                      </p>
                      <Input
                        label="Manager Name"
                        value={managerName}
                        onChange={(e) => setManagerName(e.target.value)}
                      />
                      <Input
                        label="Manager PIN *"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={managerPin}
                        onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, ''))}
                        required
                      />
                    </div>
                  </div>
                </div>

                <Button type="submit" size="lg" loading={loading} className="w-full">
                  Create Live Store &amp; Continue
                </Button>
              </form>
            </Card>
          </motion.div>
        )}
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-xs text-[var(--text-muted)] pb-2">
        KIRANA OS • Strictly Cashier &amp; Stock Manager Workspaces
      </footer>
    </div>
  );
}
