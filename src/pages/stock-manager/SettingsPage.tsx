import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  Bell,
  Cpu,
  History,
  KeyRound,
  Moon,
  Percent,
  Shield,
  Store,
  Sun,
  Users,
} from 'lucide-react';
import { db } from '@/db/database';
import type { PermissionKey, WorkspaceRole } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { useThemeStore } from '@/store/useThemeStore';
import { toast } from '@/store/useUIStore';
import {
  addStaffAndAccount,
  createOfferRule,
  markAllNotificationsRead,
  updateAppSettings,
  updateRolePermissions,
  updateStoreProfile,
} from '@/services/settingsService';
import { updateUserPin } from '@/services/authService';
import { detectHardwareCapabilities } from '@/services/hardwareService';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Select } from '@/design/components/Select';
import { Switch } from '@/design/components/Switch';
import { Badge } from '@/design/components/Badge';
import { SegmentedTabs } from '@/design/components/Tabs';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

type SettingsTab = 'store' | 'staff' | 'offers' | 'hardware' | 'logs' | 'notifications';

const CASHIER_PERMISSION_LIST: Array<{ key: PermissionKey; label: string }> = [
  { key: 'pos.billing', label: 'Create POS Bills' },
  { key: 'pos.discount', label: 'Apply Discounts' },
  { key: 'pos.returns', label: 'Process Returns & Refunds' },
  { key: 'pos.hold_resume', label: 'Hold & Resume Bills' },
  { key: 'khata.view', label: 'Customer Directory & Khata View' },
  { key: 'khata.credit_sale', label: 'Allow Khata Credit Billing' },
  { key: 'khata.collect_payment', label: 'Collect Khata Payments' },
  { key: 'cash_drawer.manage', label: 'Cash Drawer Management' },
  { key: 'reports.cashier_view', label: 'Cashier Reports View' },
];

export function SettingsPage() {
  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SettingsTab) || 'store';
  const session = useAuthStore((s) => s.session);
  const { resolved, setTheme } = useThemeStore();

  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;
  const appSettings = useLiveQuery(() => db.settings.where('key').equals('app_settings').first(), []) ?? null;
  const staffList = useLiveQuery(() => db.staff.toArray(), []) ?? [];
  const usersList = useLiveQuery(() => db.users.toArray(), []) ?? [];
  const rolesList = useLiveQuery(() => db.roles.toArray(), []) ?? [];
  const offersList = useLiveQuery(() => db.offers.toArray(), []) ?? [];
  const auditLogs = useLiveQuery(() => db.audit_logs.orderBy('createdAt').reverse().limit(60).toArray(), []) ?? [];
  const notifications = useLiveQuery(() => db.notifications.orderBy('createdAt').reverse().limit(40).toArray(), []) ?? [];

  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // Store Form State
  const [storeName, setStoreName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [gstin, setGstin] = useState('');
  const [upiId, setUpiId] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState('10');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [enableLoyalty, setEnableLoyalty] = useState(true);

  // Add Staff State
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<WorkspaceRole>('CASHIER');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [pinResetUserId, setPinResetUserId] = useState('');
  const [pinResetVal, setPinResetVal] = useState('');

  // Offer state
  const [offerName, setOfferName] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerValue, setOfferValue] = useState('5');

  const hardware = detectHardwareCapabilities();

  useEffect(() => {
    if (storeProfile) {
      setStoreName(storeProfile.storeName);
      setPhone(storeProfile.phone);
      setAddress(storeProfile.address);
      setCity(storeProfile.city);
      setPincode(storeProfile.pincode);
      setGstin(storeProfile.gstin ?? '');
      setUpiId(storeProfile.upiId ?? '');
      setReceiptFooter(storeProfile.receiptFooter);
    }
  }, [storeProfile]);

  useEffect(() => {
    if (appSettings) {
      setAutoLockMinutes(String(appSettings.autoLockMinutes));
      setAllowNegativeStock(appSettings.allowNegativeStock);
      setEnableLoyalty(appSettings.enableLoyalty);
    }
  }, [appSettings]);

  const handleSaveStoreAndSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await updateStoreProfile(
        {
          storeName,
          phone,
          address,
          city,
          pincode,
          gstin,
          upiId,
          receiptFooter,
        },
        session,
      );
      await updateAppSettings(
        {
          autoLockMinutes: Math.max(1, Number.parseInt(autoLockMinutes || '10', 10)),
          allowNegativeStock,
          enableLoyalty,
        },
        session,
      );
      toast.success('Settings Saved');
    } catch (err) {
      toast.error('Failed to save settings', (err as Error).message);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await addStaffAndAccount(
        {
          name: staffName,
          phone: staffPhone,
          role: staffRole,
          username: staffUsername,
          pin: staffPin,
        },
        session,
      );
      setStaffName('');
      setStaffPhone('');
      setStaffUsername('');
      setStaffPin('');
      toast.success('Staff Account Created');
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  const handlePinReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !pinResetUserId) return;
    try {
      await updateUserPin({ targetUserId: pinResetUserId, newPin: pinResetVal, actor: session });
      setPinResetVal('');
      toast.success('PIN Updated');
    } catch (err) {
      toast.error('PIN update failed', (err as Error).message);
    }
  };

  const cashierRoleDef = rolesList.find((r) => r.code === 'CASHIER');
  const toggleCashierPermission = async (perm: PermissionKey) => {
    if (!session || !cashierRoleDef) return;
    const exists = cashierRoleDef.permissions.includes(perm);
    const next = exists
      ? cashierRoleDef.permissions.filter((p) => p !== perm)
      : [...cashierRoleDef.permissions, perm];
    await updateRolePermissions('CASHIER', next, session);
    toast.success('Permissions Updated');
  };

  const handleAddOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await createOfferRule(
        {
          name: offerName,
          description: offerDesc,
          offerType: 'PERCENT_OFF',
          discountValue: Number.parseFloat(offerValue || '5'),
        },
        session,
      );
      setOfferName('');
      setOfferDesc('');
      toast.success('Offer Rule Added');
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants} className="space-y-2">
        <h1 className="text-xl font-extrabold text-[var(--text-primary)]">
          Store Configuration &amp; Governance
        </h1>
        <SegmentedTabs
          layoutId="settings-tabs"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'store', label: 'Store & Theme', icon: <Store className="h-3.5 w-3.5" /> },
            { id: 'staff', label: 'Staff & Roles', icon: <Users className="h-3.5 w-3.5" /> },
            { id: 'offers', label: 'Offers', icon: <Percent className="h-3.5 w-3.5" /> },
            { id: 'hardware', label: 'Hardware', icon: <Cpu className="h-3.5 w-3.5" /> },
            { id: 'logs', label: 'Audit Logs', icon: <History className="h-3.5 w-3.5" /> },
            {
              id: 'notifications',
              label: 'Alerts',
              badge: notifications.filter((n) => !n.isRead).length,
              icon: <Bell className="h-3.5 w-3.5" />,
            },
          ]}
        />
      </motion.div>

      {tab === 'store' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2">
            <form onSubmit={handleSaveStoreAndSettings} className="space-y-3.5">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Store Profile &amp; Tax</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Store Name" value={storeName} onChange={(e) => setStoreName(e.target.value)} required />
                <Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} required />
                <Input
                  label="Address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  containerClassName="sm:col-span-2"
                />
                <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
                <Input label="Pincode" value={pincode} onChange={(e) => setPincode(e.target.value)} />
                <Input label="GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
                <Input label="Store UPI ID" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
                <Input
                  label="Receipt Footer"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  containerClassName="sm:col-span-2"
                />
                <Input
                  label="Auto-Lock Inactivity (Minutes)"
                  type="number"
                  min={1}
                  max={120}
                  value={autoLockMinutes}
                  onChange={(e) => setAutoLockMinutes(e.target.value)}
                />
              </div>

              <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                <Switch
                  checked={enableLoyalty}
                  onCheckedChange={setEnableLoyalty}
                  label="Customer Loyalty Points"
                  description="Earn & redeem points inside Cashier POS"
                />
                <Switch
                  checked={allowNegativeStock}
                  onCheckedChange={setAllowNegativeStock}
                  label="Allow Negative Stock Billing"
                  description="Permit cashier billing even if local stock count is zero"
                />
              </div>

              <Button type="submit" size="lg" className="w-full">
                Save Store Configuration
              </Button>
            </form>
          </Card>

          <Card className="space-y-4 h-fit">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">Appearance Theme</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                variant={resolved === 'light' ? 'primary' : 'outline'}
                onClick={() => setTheme('light')}
                leftIcon={<Sun className="h-4 w-4" />}
              >
                Light
              </Button>
              <Button
                variant={resolved === 'dark' ? 'primary' : 'outline'}
                onClick={() => setTheme('dark')}
                leftIcon={<Moon className="h-4 w-4" />}
              >
                Dark
              </Button>
            </div>
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)] space-y-1">
              <p className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-indigo-500" /> Two-Role Enforcement
              </p>
              <p>
                Only Cashier and Stock Manager workspaces exist. Local auth protects workspace boundaries on shared counter devices.
              </p>
            </div>
          </Card>
        </div>
      )}

      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="space-y-4">
            <h2 className="text-sm font-bold">Add Staff Member (Cashier or Stock Manager)</h2>
            <form onSubmit={handleAddStaff} className="space-y-3">
              <Input label="Full Name" value={staffName} onChange={(e) => setStaffName(e.target.value)} required />
              <div className="grid grid-cols-2 gap-2.5">
                <Input label="Phone" value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} required />
                <Select
                  label="Workspace Role"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as WorkspaceRole)}
                  options={[
                    { value: 'CASHIER', label: 'Cashier' },
                    { value: 'STOCK_MANAGER', label: 'Stock Manager' },
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Input label="Username" value={staffUsername} onChange={(e) => setStaffUsername(e.target.value)} required />
                <Input
                  label="4–6 Digit PIN"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                  required
                />
              </div>
              <Button type="submit" className="w-full">
                Create Account
              </Button>
            </form>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-xs font-bold uppercase text-[var(--text-muted)] flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" /> Reset Login PIN
              </p>
              <form onSubmit={handlePinReset} className="flex gap-2">
                <select
                  value={pinResetUserId || usersList[0]?.id || ''}
                  onChange={(e) => setPinResetUserId(e.target.value)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-semibold"
                >
                  {usersList.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} ({u.role})
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="New PIN"
                  type="password"
                  maxLength={6}
                  value={pinResetVal}
                  onChange={(e) => setPinResetVal(e.target.value.replace(/\D/g, ''))}
                  containerClassName="w-28"
                  required
                />
                <Button type="submit" variant="secondary">
                  Reset
                </Button>
              </form>
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-sm font-bold">Cashier Workspace Permissions</h2>
            <div className="space-y-3">
              {CASHIER_PERMISSION_LIST.map((item) => (
                <Switch
                  key={item.key}
                  checked={cashierRoleDef?.permissions.includes(item.key) ?? false}
                  onCheckedChange={() => void toggleCashierPermission(item.key)}
                  label={item.label}
                />
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-xs font-bold uppercase text-[var(--text-muted)]">
                Active Staff ({staffList.length})
              </p>
              {staffList.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl bg-[var(--bg-app)] p-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-bold">{s.name}</span>
                  <Badge tone={s.role === 'CASHIER' ? 'indigo' : 'success'}>{s.role}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'offers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <form onSubmit={handleAddOffer} className="space-y-3">
              <h2 className="text-sm font-bold">Create Promotional Offer</h2>
              <Input label="Offer Name" value={offerName} onChange={(e) => setOfferName(e.target.value)} required />
              <Input label="Description" value={offerDesc} onChange={(e) => setOfferDesc(e.target.value)} required />
              <Input label="Discount %" type="number" value={offerValue} onChange={(e) => setOfferValue(e.target.value)} required />
              <Button type="submit" className="w-full">Save Offer</Button>
            </form>
          </Card>

          <Card className="space-y-2.5">
            <h2 className="text-sm font-bold">Active Store Offers ({offersList.length})</h2>
            {offersList.map((o) => (
              <div
                key={o.id}
                className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 flex items-center justify-between text-xs"
              >
                <div>
                  <p className="font-bold">{o.name}</p>
                  <p className="text-[var(--text-muted)]">{o.description}</p>
                </div>
                <Badge tone="success">Active</Badge>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'hardware' && (
        <Card className="space-y-3">
          <h2 className="text-sm font-bold">Browser Hardware Capabilities (Live Detection)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold">Camera Barcode Scanner (ZXing)</p>
                <p className="text-[var(--text-muted)]">Uses getUserMedia video feed</p>
              </div>
              <Badge tone={hardware.cameraScannerSupported ? 'success' : 'warning'}>
                {hardware.cameraScannerSupported ? 'Available' : 'Unavailable'}
              </Badge>
            </div>
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold">USB / Bluetooth HID Scanner</p>
                <p className="text-[var(--text-muted)]">Keyboard wedge auto-capture</p>
              </div>
              <Badge tone="success">Ready</Badge>
            </div>
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold">58mm / 80mm Thermal Printer (Web Serial)</p>
                <p className="text-[var(--text-muted)]">Manual Print/PDF fallback always ready</p>
              </div>
              <Badge tone={hardware.webSerialSupported ? 'success' : 'neutral'}>
                {hardware.webSerialSupported ? 'Supported' : 'Print Fallback'}
              </Badge>
            </div>
            <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold">Bluetooth Weight Scale (GATT 0x181D)</p>
                <p className="text-[var(--text-muted)]">Manual weight entry fallback always ready</p>
              </div>
              <Badge tone={hardware.webBluetoothSupported ? 'success' : 'neutral'}>
                {hardware.webBluetoothSupported ? 'Supported' : 'Manual Fallback'}
              </Badge>
            </div>
          </div>
        </Card>
      )}

      {tab === 'logs' && (
        <Card className="space-y-2.5">
          <h2 className="text-sm font-bold">Security &amp; Operations Audit Trail</h2>
          <div className="space-y-2 max-h-[55dvh] overflow-y-auto">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-[var(--text-primary)]">{log.action}</span>
                  <p className="text-[var(--text-muted)] mt-0.5">{log.summary}</p>
                </div>
                <div className="text-right text-[11px] text-[var(--text-muted)]">
                  <p className="font-semibold">{log.userName}</p>
                  <p>{new Date(log.createdAt).toLocaleString('en-IN')}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'notifications' && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Store Alerts &amp; Notifications</h2>
            <Button size="sm" variant="outline" onClick={() => void markAllNotificationsRead()}>
              Mark All Read
            </Button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">No notifications.</p>
          ) : (
            <div className="space-y-2">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold">{n.title}</p>
                    <p className="text-[var(--text-muted)]">{n.message}</p>
                  </div>
                  <Badge tone={n.isRead ? 'neutral' : 'warning'}>
                    {n.isRead ? 'Read' : 'New'}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </motion.div>
  );
}
