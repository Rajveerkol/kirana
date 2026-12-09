import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Banknote,
  BookOpen,
  Check,
  CreditCard,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Scale,
  ScanBarcode,
  Search,
  ShoppingBag,
  Smartphone,
  Split,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '@/db/database';
import type { Bill, BillItem, Customer, PaymentMode, Product } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import { toast } from '@/store/useUIStore';
import {
  completeBill,
  computeCartSummary,
  holdCurrentBill,
} from '@/services/billingService';
import { createCustomer } from '@/services/customerService';
import { readOnceFromBluetoothScale } from '@/services/hardwareService';
import {
  computeLoosePricePaise,
  formatBaseQuantity,
  getUnitShortLabel,
  isLooseUnit,
  isVolumeUnit,
  LOOSE_VOLUME_PRESETS_ML,
  LOOSE_WEIGHT_PRESETS_GRAMS,
} from '@/domain/units';
import {
  computeNoteBreakdown,
  formatINR,
  paiseToRupees,
  rupeesToPaise,
} from '@/domain/money';
import { Button } from '@/design/components/Button';
import { Card } from '@/design/components/Card';
import { Badge } from '@/design/components/Badge';
import { Input } from '@/design/components/Input';
import { BottomSheet } from '@/design/components/BottomSheet';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { BarcodeScannerSheet } from '@/components/BarcodeScannerSheet';
import { ReceiptPreviewSheet } from '@/components/ReceiptPreviewSheet';
import { SPRING_SNAPPY } from '@/design/animations';
import { cn } from '@/domain/cn';

export function PosBillingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useAuthStore((s) => s.session);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const heldBills = useLiveQuery(() => db.held_bills.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;
  const appSettings = useLiveQuery(() => db.settings.where('key').equals('app_settings').first(), []) ?? null;

  const cart = useCartStore();

  const [query, setQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [scannerOpen, setScannerOpen] = useState(searchParams.get('scan') === '1');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [looseProduct, setLooseProduct] = useState<Product | null>(null);
  const [customLooseInput, setCustomLooseInput] = useState('500');
  const [customLooseUnit, setCustomLooseUnit] = useState<'small' | 'large'>('small');
  const [scaleLoading, setScaleLoading] = useState(false);

  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');

  const [heldSheetOpen, setHeldSheetOpen] = useState(false);
  const [holdLabel, setHoldLabel] = useState('');

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [cashTenderedRupees, setCashTenderedRupees] = useState('');
  const [splitCashRupees, setSplitCashRupees] = useState('');
  const [splitUpiRupees, setSplitUpiRupees] = useState('');
  const [splitCardRupees, setSplitCardRupees] = useState('');
  const [splitKhataRupees, setSplitKhataRupees] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [submittingBill, setSubmittingBill] = useState(false);
  const [clientBillKey, setClientBillKey] = useState(() => `bill-${Date.now()}`);

  const [completedReceipt, setCompletedReceipt] = useState<{
    bill: Bill;
    items: BillItem[];
  } | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const selectedCustomer: Customer | undefined = useMemo(
    () => customers.find((c) => c.id === cart.customerId),
    [customers, cart.customerId],
  );

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (activeCategoryId !== 'ALL' && p.categoryId !== activeCategoryId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, activeCategoryId, query]);

  const cartSummary = useMemo(() => {
    const pointValuePaise = appSettings?.loyaltyPointValuePaise ?? 50;
    const loyaltyDiscountPaise = cart.redeemLoyaltyPoints * pointValuePaise;
    try {
      return computeCartSummary({
        items: cart.items,
        productById: productMap,
        billDiscountType: cart.billDiscountType,
        billDiscountValue: cart.billDiscountValue,
        loyaltyDiscountPaise,
        isInterState: cart.isInterState,
      });
    } catch {
      return null;
    }
  }, [
    cart.items,
    cart.billDiscountType,
    cart.billDiscountValue,
    cart.redeemLoyaltyPoints,
    cart.isInterState,
    productMap,
    appSettings?.loyaltyPointValuePaise,
  ]);

  const handleProductTap = useCallback(
    (product: Product) => {
      if (!appSettings?.allowNegativeStock && product.currentStockBase <= 0) {
        toast.error('Out of stock', `${product.name} has 0 stock left.`);
        return;
      }
      if (isLooseUnit(product.unit)) {
        setLooseProduct(product);
        setCustomLooseUnit('small');
        setCustomLooseInput(isVolumeUnit(product.unit) ? '500' : '500');
        return;
      }
      cart.addProduct(product);
    },
    [appSettings?.allowNegativeStock, cart],
  );

  const handleBarcodeDetected = useCallback(
    (code: string) => {
      const matched = activeProducts.find(
        (p) => p.barcode === code.trim() || p.sku.toLowerCase() === code.trim().toLowerCase(),
      );
      if (!matched) {
        toast.warning('Barcode not found', `No active product matches "${code}".`);
        setQuery(code);
        return;
      }
      handleProductTap(matched);
      toast.success('Scanned', matched.name);
    },
    [activeProducts, handleProductTap],
  );

  // Sync URL scan parameter cleanup
  useEffect(() => {
    if (searchParams.get('scan') === '1') {
      setScannerOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // USB / Bluetooth HID Keyboard Scanner Listener
  useEffect(() => {
    let buffer = '';
    let lastTime = 0;

    const handleScannerKeys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      const now = performance.now();
      if (now - lastTime > 80) {
        buffer = '';
      }
      lastTime = now;

      if (e.key === 'Enter' && buffer.length >= 4 && !isTextInput) {
        e.preventDefault();
        const code = buffer;
        buffer = '';
        handleBarcodeDetected(code);
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleScannerKeys);
    return () => window.removeEventListener('keydown', handleScannerKeys);
  }, [handleBarcodeDetected]);

  // POS Keyboard Shortcuts (F1-F7 & Escape)
  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F2') {
        e.preventDefault();
        cart.clearCart();
        toast.info('New Bill Started');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setCustomerSheetOpen(true);
      } else if (e.key === 'F4') {
        e.preventDefault();
        setHeldSheetOpen(true);
      } else if (e.key === 'F5') {
        e.preventDefault();
        setHeldSheetOpen(true);
      } else if (e.key === 'F6' && cart.items.length > 0) {
        e.preventDefault();
        openCheckout('CASH');
      } else if (e.key === 'F7' && cart.items.length > 0) {
        e.preventDefault();
        openCheckout('UPI');
      }
    };
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  });

  const openCheckout = (mode: PaymentMode = 'CASH') => {
    if (!cartSummary || cart.items.length === 0) return;
    setPaymentMode(mode);
    const totalRupees = paiseToRupees(cartSummary.grandTotalPaise).toFixed(2);
    setCashTenderedRupees(totalRupees);
    setSplitCashRupees(totalRupees);
    setSplitUpiRupees('0');
    setSplitCardRupees('0');
    setSplitKhataRupees('0');
    setClientBillKey(`bill-${Date.now()}-${Math.floor(Math.random() * 999)}`);
    setCheckoutOpen(true);
  };

  // Generate dynamic UPI QR inside Checkout when UPI mode is active
  useEffect(() => {
    if (!checkoutOpen || !cartSummary || !storeProfile?.upiId) {
      setUpiQrUrl('');
      return;
    }
    const amtPaise =
      paymentMode === 'UPI'
        ? cartSummary.grandTotalPaise
        : paymentMode === 'SPLIT'
          ? rupeesToPaise(splitUpiRupees || '0')
          : 0;
    if (amtPaise <= 0) {
      setUpiQrUrl('');
      return;
    }
    const uri = `upi://pay?pa=${encodeURIComponent(storeProfile.upiId)}&pn=${encodeURIComponent(
      storeProfile.storeName,
    )}&am=${(amtPaise / 100).toFixed(2)}&cu=INR`;
    QRCode.toDataURL(uri, { width: 150, margin: 1 })
      .then(setUpiQrUrl)
      .catch(() => setUpiQrUrl(''));
  }, [checkoutOpen, paymentMode, cartSummary, storeProfile, splitUpiRupees]);

  const handleAddLooseWeight = (baseQty: number) => {
    if (!looseProduct || baseQty <= 0) return;
    if (!appSettings?.allowNegativeStock && looseProduct.currentStockBase < baseQty) {
      toast.error(
        'Insufficient bulk stock',
        `Only ${formatBaseQuantity(looseProduct.currentStockBase, looseProduct.unit)} available.`,
      );
      return;
    }
    cart.addProduct(looseProduct, baseQty);
    setLooseProduct(null);
  };

  const handleReadScale = async () => {
    setScaleLoading(true);
    try {
      const res = await readOnceFromBluetoothScale();
      setCustomLooseUnit('small');
      setCustomLooseInput(String(res.weightGrams));
      toast.success('Scale Read', `${res.weightGrams}g from ${res.deviceName}`);
    } catch (err) {
      toast.warning('Scale Unavailable', (err as Error).message);
    } finally {
      setScaleLoading(false);
    }
  };

  const handleHoldBill = async () => {
    if (!session || cart.items.length === 0) return;
    try {
      const held = await holdCurrentBill(
        {
          label: holdLabel.trim() || selectedCustomer?.name || 'Walk-in Hold',
          customerId: selectedCustomer?.id,
          customerName: selectedCustomer?.name,
          billDiscountType: cart.billDiscountType,
          billDiscountValue: cart.billDiscountValue,
          items: cart.items,
          notes: cart.notes,
        },
        session,
      );
      cart.clearCart();
      setHoldLabel('');
      setHeldSheetOpen(false);
      toast.success('Bill Held', `Saved as ${held.holdCode}`);
    } catch (err) {
      toast.error('Could not hold bill', (err as Error).message);
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      const created = await createCustomer(
        {
          name: quickCustName,
          phone: quickCustPhone,
          creditLimitRupees: 5000,
          openingBalanceRupees: 0,
        },
        session,
      );
      cart.setCustomer(created.id);
      setQuickCustName('');
      setQuickCustPhone('');
      setCustomerSheetOpen(false);
      toast.success('Customer Added & Selected', created.name);
    } catch (err) {
      toast.error('Failed to add customer', (err as Error).message);
    }
  };

  const handleCompletePayment = async () => {
    if (!session || !cartSummary) return;
    const grand = cartSummary.grandTotalPaise;

    let cashPaise = 0;
    let upiPaise = 0;
    let cardPaise = 0;
    let khataPaise = 0;
    let cashTenderedPaise = 0;

    if (paymentMode === 'CASH') {
      cashPaise = grand;
      cashTenderedPaise = rupeesToPaise(cashTenderedRupees || '0');
      if (cashTenderedPaise < grand) {
        toast.error('Cash tendered is less than bill total');
        return;
      }
    } else if (paymentMode === 'UPI') {
      upiPaise = grand;
    } else if (paymentMode === 'CARD') {
      cardPaise = grand;
    } else if (paymentMode === 'KHATA') {
      khataPaise = grand;
    } else {
      cashPaise = rupeesToPaise(splitCashRupees || '0');
      upiPaise = rupeesToPaise(splitUpiRupees || '0');
      cardPaise = rupeesToPaise(splitCardRupees || '0');
      khataPaise = rupeesToPaise(splitKhataRupees || '0');
      cashTenderedPaise = cashPaise;
      if (cashPaise + upiPaise + cardPaise + khataPaise !== grand) {
        toast.error(
          'Split mismatch',
          `Allocated sum must equal ${formatINR(grand)}.`,
        );
        return;
      }
    }

    setSubmittingBill(true);
    try {
      const res = await completeBill(
        {
          items: cart.items,
          customerId: cart.customerId,
          billDiscountType: cart.billDiscountType,
          billDiscountValue: cart.billDiscountValue,
          redeemLoyaltyPoints: cart.redeemLoyaltyPoints,
          isInterState: cart.isInterState,
          paymentMode,
          payment: {
            cashPaise,
            upiPaise,
            cardPaise,
            khataPaise,
            cashTenderedPaise,
            upiReference: upiRef.trim() || undefined,
          },
          heldBillIdToDelete: cart.resumedHeldBillId,
          notes: cart.notes,
          clientBillKey,
        },
        session,
      );

      cart.clearCart();
      setCheckoutOpen(false);
      setMobileCartOpen(false);
      setUpiRef('');
      setCompletedReceipt(res);
      toast.success('Bill Completed!', res.bill.billNumber);
    } catch (err) {
      toast.error('Checkout Failed', (err as Error).message);
    } finally {
      setSubmittingBill(false);
    }
  };

  const cashTenderedPaiseNum = rupeesToPaise(cashTenderedRupees || '0');
  const changeDuePaise =
    paymentMode === 'CASH' && cartSummary
      ? Math.max(0, cashTenderedPaiseNum - cartSummary.grandTotalPaise)
      : 0;
  const noteBreakdown = useMemo(() => computeNoteBreakdown(changeDuePaise), [changeDuePaise]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q),
    );
  }, [customers, customerQuery]);

  const renderCartContents = () => (
    <div className="flex flex-col h-full gap-3">
      {/* Customer + Hold Bar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setCustomerSheetOpen(true)}
          className="flex-1 min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 flex items-center justify-between gap-2 text-left text-xs font-semibold hover:border-indigo-500/40 cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Users className="h-4 w-4 text-indigo-500 shrink-0" />
            <span className="truncate">
              {selectedCustomer ? `${selectedCustomer.name} (${selectedCustomer.phone})` : 'Walk-in Customer'}
            </span>
          </span>
          {selectedCustomer && selectedCustomer.currentBalancePaise > 0 && (
            <Badge tone="warning">Due {formatINR(selectedCustomer.currentBalancePaise)}</Badge>
          )}
        </button>

        {selectedCustomer && (
          <button
            type="button"
            onClick={() => cart.setCustomer(undefined)}
            aria-label="Clear customer"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-500"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <Button
          variant="outline"
          size="sm"
          onClick={() => setHeldSheetOpen(true)}
          leftIcon={<PauseCircle className="h-4 w-4" />}
        >
          Hold {heldBills.length > 0 ? `(${heldBills.length})` : ''}
        </Button>
      </div>

      {/* Cart Line Items */}
      <div className="flex-1 overflow-y-auto space-y-2 max-h-[38dvh] lg:max-h-[46dvh] pr-0.5">
        {cart.items.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-2xl">
            Tap products or scan a barcode to build the bill
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {cart.items.map((item) => {
              const prod = productMap.get(item.productId);
              if (!prod) return null;
              const lineComp = cartSummary?.computedLines.find((l) => l.product.id === prod.id);
              return (
                <motion.div
                  key={item.productId}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={SPRING_SNAPPY}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                        {prod.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {formatINR(prod.sellingPricePaise)}/{getUnitShortLabel(prod.unit)}
                        {prod.gstRatePercent > 0 && ` • GST ${prod.gstRatePercent}%`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => cart.removeItem(prod.id)}
                      aria-label={`Remove ${prod.name}`}
                      className="text-[var(--text-muted)] hover:text-red-500 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => cart.decrementItem(prod)}
                        aria-label="Decrease quantity"
                        className="h-8 w-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[64px] text-center text-xs font-bold tabular-nums text-[var(--text-primary)]">
                        {formatBaseQuantity(item.quantityBase, prod.unit)}
                      </span>
                      <button
                        type="button"
                        onClick={() => cart.incrementItem(prod)}
                        aria-label="Increase quantity"
                        className="h-8 w-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums">
                      {formatINR(lineComp?.lineTotalPaise ?? 0)}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>

      {/* Discount & Loyalty Options */}
      {cart.items.length > 0 && cartSummary && (
        <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 h-10">
              <span className="text-[11px] font-bold text-[var(--text-muted)] mr-1.5">Disc</span>
              <select
                aria-label="Discount type"
                value={cart.billDiscountType}
                onChange={(e) =>
                  cart.setBillDiscount(e.target.value as 'flat' | 'percent', 0)
                }
                className="text-xs font-semibold bg-transparent focus:outline-none mr-1"
              >
                <option value="flat">₹</option>
                <option value="percent">%</option>
              </select>
              <input
                type="number"
                min={0}
                aria-label="Discount value"
                value={
                  cart.billDiscountType === 'flat'
                    ? paiseToRupees(cart.billDiscountValue) || ''
                    : cart.billDiscountValue || ''
                }
                onChange={(e) => {
                  const val = Number.parseFloat(e.target.value || '0');
                  cart.setBillDiscount(
                    cart.billDiscountType,
                    cart.billDiscountType === 'flat' ? rupeesToPaise(val) : Math.min(100, Math.max(0, val)),
                  );
                }}
                placeholder="0"
                className="w-full text-right text-xs font-bold bg-transparent focus:outline-none tabular-nums"
              />
            </div>

            {selectedCustomer && selectedCustomer.loyaltyPoints > 0 ? (
              <button
                type="button"
                onClick={() =>
                  cart.setRedeemLoyaltyPoints(
                    cart.redeemLoyaltyPoints > 0 ? 0 : selectedCustomer.loyaltyPoints,
                  )
                }
                className={cn(
                  'h-10 rounded-xl border px-2.5 text-xs font-semibold transition-colors cursor-pointer truncate',
                  cart.redeemLoyaltyPoints > 0
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[var(--bg-app)] border-[var(--border-strong)] text-[var(--text-secondary)]',
                )}
              >
                {cart.redeemLoyaltyPoints > 0
                  ? `Using ${cart.redeemLoyaltyPoints} pts`
                  : `Redeem ${selectedCustomer.loyaltyPoints} pts`}
              </button>
            ) : (
              <label className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
                <span>IGST</span>
                <input
                  type="checkbox"
                  checked={cart.isInterState}
                  onChange={(e) => cart.setIsInterState(e.target.checked)}
                />
              </label>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Subtotal ({cart.items.length} items)</span>
              <span className="tabular-nums">{formatINR(cartSummary.subtotalPaise)}</span>
            </div>
            {cartSummary.totalDiscountPaise > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Discount</span>
                <span className="tabular-nums">-{formatINR(cartSummary.totalDiscountPaise)}</span>
              </div>
            )}
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>GST ({cart.isInterState ? 'IGST' : 'CGST+SGST'})</span>
              <span className="tabular-nums">{formatINR(cartSummary.totalTaxPaise)}</span>
            </div>
            <div className="flex justify-between items-baseline pt-1.5 border-t border-[var(--border-subtle)]">
              <span className="text-sm font-bold text-[var(--text-primary)]">Grand Total</span>
              <span className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                <AnimatedNumber value={cartSummary.grandTotalPaise} format="inr" />
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Button
              variant="outline"
              onClick={() => cart.clearCart()}
              className="text-red-500 border-red-500/25 hover:bg-red-500/10"
            >
              Clear
            </Button>
            <Button
              variant="success"
              onClick={() => openCheckout('CASH')}
              className="col-span-2"
            >
              Pay {formatINR(cartSummary.grandTotalPaise)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-12 gap-4">
      {/* Left: Search, Categories & Product Grid */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3.5">
        {/* Top Search + Scanner Strip */}
        <div className="flex gap-2">
          <Input
            ref={searchInputRef}
            placeholder="Search product, SKU or barcode (F1)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            rightSlot={
              query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-1.5 text-[var(--text-muted)]"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )
            }
            containerClassName="flex-1"
          />
          <Button
            variant="secondary"
            onClick={() => setScannerOpen(true)}
            leftIcon={<ScanBarcode className="h-4.5 w-4.5" />}
            aria-label="Open barcode scanner"
          >
            <span className="hidden sm:inline">Scan</span>
          </Button>
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveCategoryId('ALL')}
            className={cn(
              'min-h-[38px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap border transition-all cursor-pointer',
              activeCategoryId === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
            )}
          >
            All ({activeProducts.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategoryId(cat.id)}
              className={cn(
                'min-h-[38px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5',
                activeCategoryId === cat.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: cat.color }}
              />
              {cat.name}
            </button>
          ))}
        </div>

        {/* Keyboard Shortcut Hint Bar (Desktop) */}
        <div className="hidden lg:flex items-center gap-3 text-[11px] text-[var(--text-muted)] px-1">
          <span>F1 Search</span>
          <span>•</span>
          <span>F2 New Bill</span>
          <span>•</span>
          <span>F3 Customer</span>
          <span>•</span>
          <span>F4 Hold/Resume</span>
          <span>•</span>
          <span>F6 Cash</span>
          <span>•</span>
          <span>F7 UPI</span>
        </div>

        {/* Responsive Product Grid */}
        {filteredProducts.length === 0 ? (
          <Card className="text-center py-10 text-sm text-[var(--text-muted)]">
            No matching products found.
          </Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
            {filteredProducts.map((product) => {
              const inCart = cart.items.find((i) => i.productId === product.id);
              const outOfStock = product.currentStockBase <= 0;
              const lowStock = !outOfStock && product.currentStockBase <= product.minStockBase;
              return (
                <motion.button
                  key={product.id}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleProductTap(product)}
                  className={cn(
                    'relative text-left rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition-all cursor-pointer select-none min-h-[124px]',
                    inCart
                      ? 'border-indigo-500 bg-indigo-500/[0.06] ring-1 ring-indigo-500/30'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] shadow-[var(--shadow-card)]',
                    outOfStock && !appSettings?.allowNegativeStock && 'opacity-55',
                  )}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
                      {product.brand}
                    </span>
                    {isLooseUnit(product.unit) ? (
                      <Badge tone="indigo" icon={<Scale className="h-2.5 w-2.5" />}>
                        Loose
                      </Badge>
                    ) : outOfStock ? (
                      <Badge tone="danger">0 Stock</Badge>
                    ) : lowStock ? (
                      <Badge tone="warning" pulse>
                        Low
                      </Badge>
                    ) : null}
                  </div>

                  <div>
                    <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)] line-clamp-2 leading-snug">
                      {product.name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      Stock: {formatBaseQuantity(product.currentStockBase, product.unit)}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-1 pt-1">
                    <div>
                      <span className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] tabular-nums">
                        {formatINR(product.sellingPricePaise)}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        /{getUnitShortLabel(product.unit)}
                      </span>
                    </div>
                    {inCart && (
                      <span className="rounded-full bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-bold tabular-nums">
                        {formatBaseQuantity(inCart.quantityBase, product.unit)}
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Desktop Persistent Cart Panel */}
      <div className="hidden lg:block lg:col-span-5 xl:col-span-4">
        <Card elevated className="sticky top-20 flex flex-col max-h-[calc(100dvh-6.5rem)]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4.5 w-4.5 text-indigo-600" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Active Bill</h2>
            </div>
            {cart.resumedHeldBillId && <Badge tone="indigo">Resumed Hold</Badge>}
          </div>
          {renderCartContents()}
        </Card>
      </div>

      {/* Mobile Sticky Bottom Cart Floating Bar */}
      {cart.items.length > 0 && cartSummary && (
        <motion.div
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="lg:hidden fixed bottom-[calc(var(--nav-height)+0.6rem+var(--safe-bottom))] left-3 right-3 z-30"
        >
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-blue-800 text-white p-3 shadow-[var(--shadow-elevated)] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="flex-1 text-left flex items-center gap-3 min-w-0 cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center font-extrabold text-sm tabular-nums shrink-0">
                {cart.items.length}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-indigo-100 truncate">
                  {selectedCustomer ? selectedCustomer.name : 'Tap to edit cart & discounts'}
                </p>
                <p className="text-base font-extrabold tabular-nums">
                  {formatINR(cartSummary.grandTotalPaise)}
                </p>
              </div>
            </button>
            <Button
              size="sm"
              onClick={() => openCheckout('CASH')}
              className="bg-white text-slate-900 hover:bg-indigo-50 border-0 shadow-none shrink-0"
            >
              Checkout
            </Button>
          </div>
        </motion.div>
      )}

      {/* Mobile Cart Sheet */}
      <BottomSheet
        open={mobileCartOpen}
        onClose={() => setMobileCartOpen(false)}
        title="Current Bill Cart"
        subtitle="Adjust quantities, discounts & customer"
      >
        {renderCartContents()}
      </BottomSheet>

      {/* Loose Weight / Volume Quick Picker Sheet */}
      <BottomSheet
        open={Boolean(looseProduct)}
        onClose={() => setLooseProduct(null)}
        title={looseProduct?.name ?? 'Loose Weight'}
        subtitle={
          looseProduct
            ? `Rate: ${formatINR(looseProduct.sellingPricePaise)}/${getUnitShortLabel(
                looseProduct.unit,
              )} • Stock: ${formatBaseQuantity(looseProduct.currentStockBase, looseProduct.unit)}`
            : ''
        }
      >
        {looseProduct && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(isVolumeUnit(looseProduct.unit)
                ? LOOSE_VOLUME_PRESETS_ML
                : LOOSE_WEIGHT_PRESETS_GRAMS
              ).map((preset) => {
                const price = computeLoosePricePaise(
                  looseProduct.sellingPricePaise,
                  preset,
                  looseProduct.unit,
                );
                return (
                  <motion.button
                    key={preset}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => handleAddLooseWeight(preset)}
                    className="min-h-[60px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-app)] p-2.5 flex flex-col items-center justify-center hover:border-indigo-500 cursor-pointer"
                  >
                    <span className="text-sm font-extrabold text-[var(--text-primary)]">
                      {formatBaseQuantity(preset, looseProduct.unit)}
                    </span>
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {formatINR(price)}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Custom {isVolumeUnit(looseProduct.unit) ? 'Volume' : 'Weight'}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  loading={scaleLoading}
                  onClick={() => void handleReadScale()}
                  leftIcon={<Scale className="h-3.5 w-3.5" />}
                >
                  Read BLE Scale
                </Button>
              </div>
              <div className="flex gap-2">
                <Input
                  type="number"
                  step="any"
                  value={customLooseInput}
                  onChange={(e) => setCustomLooseInput(e.target.value)}
                  containerClassName="flex-1"
                />
                <select
                  value={customLooseUnit}
                  onChange={(e) => setCustomLooseUnit(e.target.value as 'small' | 'large')}
                  className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold"
                >
                  <option value="small">{isVolumeUnit(looseProduct.unit) ? 'ml' : 'g'}</option>
                  <option value="large">{isVolumeUnit(looseProduct.unit) ? 'L' : 'kg'}</option>
                </select>
                <Button
                  onClick={() => {
                    const num = Number.parseFloat(customLooseInput || '0');
                    const base = customLooseUnit === 'large' ? Math.round(num * 1000) : Math.round(num);
                    handleAddLooseWeight(base);
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Customer Picker & Quick Add Sheet */}
      <BottomSheet
        open={customerSheetOpen}
        onClose={() => setCustomerSheetOpen(false)}
        title="Select Customer"
        subtitle="Link bill for Udhaar Khata & loyalty points"
      >
        <div className="space-y-4">
          <Input
            placeholder="Search customer by name or mobile..."
            value={customerQuery}
            onChange={(e) => setCustomerQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {filteredCustomers.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  cart.setCustomer(c.id);
                  setCustomerSheetOpen(false);
                }}
                className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between text-left hover:border-indigo-500/40 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">{c.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {c.phone} • {c.loyaltyPoints} pts
                  </p>
                </div>
                <div className="text-right">
                  {c.currentBalancePaise > 0 ? (
                    <Badge tone="warning">Due {formatINR(c.currentBalancePaise)}</Badge>
                  ) : (
                    <Badge tone="success">Settled</Badge>
                  )}
                </div>
              </button>
            ))}
          </div>

          <form
            onSubmit={handleQuickAddCustomer}
            className="border-t border-[var(--border-subtle)] pt-3 space-y-2.5"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5" /> Quick Add Customer
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                placeholder="Full Name"
                value={quickCustName}
                onChange={(e) => setQuickCustName(e.target.value)}
                required
              />
              <Input
                placeholder="10-digit Phone"
                type="tel"
                value={quickCustPhone}
                onChange={(e) => setQuickCustPhone(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="secondary" className="w-full">
              Add &amp; Link Customer
            </Button>
          </form>
        </div>
      </BottomSheet>

      {/* Hold & Resume Bills Sheet */}
      <BottomSheet
        open={heldSheetOpen}
        onClose={() => setHeldSheetOpen(false)}
        title="Hold & Resume Bills"
        subtitle="Park current cart or restore a paused customer basket"
      >
        <div className="space-y-4">
          {cart.items.length > 0 && (
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-indigo-600 dark:text-indigo-300">
                Park Current Bill ({cart.items.length} items)
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="Reference label (e.g. Blue Shirt Aunty)"
                  value={holdLabel}
                  onChange={(e) => setHoldLabel(e.target.value)}
                  containerClassName="flex-1"
                />
                <Button onClick={() => void handleHoldBill()}>Hold</Button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Parked Bills ({heldBills.length})
            </p>
            {heldBills.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No held bills right now.
              </p>
            ) : (
              heldBills.map((hb) => (
                <div
                  key={hb.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      {hb.holdCode} • {hb.label}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {hb.items.length} items •{' '}
                      {new Date(hb.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => {
                        cart.loadHeldBill(hb);
                        setHeldSheetOpen(false);
                        toast.info('Bill Resumed', hb.holdCode);
                      }}
                      leftIcon={<PlayCircle className="h-3.5 w-3.5" />}
                    >
                      Resume
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => void db.held_bills.delete(hb.id)}
                      aria-label="Discard held bill"
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </BottomSheet>

      {/* Payment Bottom Sheet */}
      <BottomSheet
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Collect Payment"
        subtitle={
          cartSummary
            ? `Grand Total: ${formatINR(cartSummary.grandTotalPaise)} • ${cart.items.length} items`
            : ''
        }
        maxWidthClass="sm:max-w-xl"
      >
        {cartSummary && (
          <div className="space-y-4">
            {/* Payment Mode Grid */}
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  { mode: 'CASH', label: 'Cash', icon: Banknote },
                  { mode: 'UPI', label: 'UPI', icon: Smartphone },
                  { mode: 'CARD', label: 'Card', icon: CreditCard },
                  { mode: 'KHATA', label: 'Khata', icon: BookOpen },
                  { mode: 'SPLIT', label: 'Split', icon: Split },
                ] as const
              ).map(({ mode, label, icon: Icon }) => {
                const active = paymentMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={cn(
                      'min-h-[56px] rounded-2xl border flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all cursor-pointer',
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-[var(--shadow-glow-indigo)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)]',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMode === 'CASH' && (
              <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4">
                <Input
                  label="Cash Tendered (₹)"
                  type="number"
                  step="0.01"
                  value={cashTenderedRupees}
                  onChange={(e) => setCashTenderedRupees(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    paiseToRupees(cartSummary.grandTotalPaise),
                    Math.ceil(paiseToRupees(cartSummary.grandTotalPaise) / 50) * 50,
                    Math.ceil(paiseToRupees(cartSummary.grandTotalPaise) / 100) * 100,
                    500,
                    1000,
                    2000,
                  ]
                    .filter((v, i, arr) => v >= paiseToRupees(cartSummary.grandTotalPaise) && arr.indexOf(v) === i)
                    .slice(0, 5)
                    .map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTenderedRupees(String(amt))}
                        className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-bold tabular-nums cursor-pointer"
                      >
                        ₹{amt}
                      </button>
                    ))}
                </div>

                {changeDuePaise > 0 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        Return Change
                      </span>
                      <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINR(changeDuePaise)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {noteBreakdown.items.map((item) => (
                        <Badge key={item.rupees} tone="success">
                          ₹{item.rupees} × {item.count}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {paymentMode === 'UPI' && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 flex flex-col items-center gap-3 text-center">
                {upiQrUrl ? (
                  <img src={upiQrUrl} alt="UPI Payment QR" className="w-36 h-36 rounded-xl bg-white p-2" />
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    Configure Store UPI ID in Settings to display live dynamic QR code.
                  </p>
                )}
                <Input
                  label="UPI Transaction Ref (Optional)"
                  placeholder="Last 4–12 digits UTR"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                  containerClassName="w-full text-left"
                />
              </div>
            )}

            {paymentMode === 'CARD' && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-2">
                <p className="text-xs text-[var(--text-muted)]">
                  Manual POS Card Terminal Recording — collect payment on your swipe machine then confirm below.
                </p>
                <Input
                  label="Card Approval / RRN (Optional)"
                  placeholder="e.g. 429811"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                />
              </div>
            )}

            {paymentMode === 'KHATA' && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-3">
                {selectedCustomer ? (
                  <>
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Customer</span>
                      <span className="font-bold">{selectedCustomer.name}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Current Udhaar</span>
                      <span className="font-bold tabular-nums">
                        {formatINR(selectedCustomer.currentBalancePaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">New Projected Udhaar</span>
                      <span className="font-bold text-amber-600 tabular-nums">
                        {formatINR(selectedCustomer.currentBalancePaise + cartSummary.grandTotalPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Credit Limit</span>
                      <span className="font-bold tabular-nums">
                        {formatINR(selectedCustomer.creditLimitPaise)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-center space-y-2">
                    <p className="text-xs text-red-500 font-semibold">
                      Select a customer first to bill on Udhaar Khata.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCustomerSheetOpen(true)}
                    >
                      Choose Customer
                    </Button>
                  </div>
                )}
              </div>
            )}

            {paymentMode === 'SPLIT' && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <Input
                    label="Cash (₹)"
                    type="number"
                    step="0.01"
                    value={splitCashRupees}
                    onChange={(e) => setSplitCashRupees(e.target.value)}
                  />
                  <Input
                    label="UPI (₹)"
                    type="number"
                    step="0.01"
                    value={splitUpiRupees}
                    onChange={(e) => setSplitUpiRupees(e.target.value)}
                  />
                  <Input
                    label="Card (₹)"
                    type="number"
                    step="0.01"
                    value={splitCardRupees}
                    onChange={(e) => setSplitCardRupees(e.target.value)}
                  />
                  <Input
                    label="Khata (₹)"
                    type="number"
                    step="0.01"
                    value={splitKhataRupees}
                    onChange={(e) => setSplitKhataRupees(e.target.value)}
                  />
                </div>
                <div className="flex justify-between text-xs font-bold">
                  <span>Allocated Total</span>
                  <span className="tabular-nums">
                    {formatINR(
                      rupeesToPaise(splitCashRupees || '0') +
                        rupeesToPaise(splitUpiRupees || '0') +
                        rupeesToPaise(splitCardRupees || '0') +
                        rupeesToPaise(splitKhataRupees || '0'),
                    )}{' '}
                    / {formatINR(cartSummary.grandTotalPaise)}
                  </span>
                </div>
              </div>
            )}

            <Button
              size="lg"
              variant="success"
              loading={submittingBill}
              onClick={() => void handleCompletePayment()}
              leftIcon={<Check className="h-5 w-5" />}
              className="w-full"
            >
              Confirm &amp; Complete Bill ({formatINR(cartSummary.grandTotalPaise)})
            </Button>
          </div>
        )}
      </BottomSheet>

      {/* Camera / Manual Barcode Sheet */}
      <BarcodeScannerSheet
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* Completed Bill Receipt Preview */}
      <ReceiptPreviewSheet
        open={Boolean(completedReceipt)}
        onClose={() => setCompletedReceipt(null)}
        bill={completedReceipt?.bill ?? null}
        items={completedReceipt?.items ?? []}
        store={storeProfile}
        showSuccessBanner
      />
    </div>
  );
}
