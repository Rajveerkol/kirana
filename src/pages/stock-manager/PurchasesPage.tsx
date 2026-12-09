import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  ClipboardList,
  GitCompare,
  PackageCheck,
  Plus,
  Truck,
  Wallet,
} from 'lucide-react';
import { db } from '@/db/database';
import type { PurchaseOrder, Supplier, SupplierLedgerEntry } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import {
  createPurchaseOrder,
  createSupplier,
  getSupplierRateComparison,
  receiveGoodsNote,
  recordSupplierPayment,
} from '@/services/supplierService';
import { formatINR, paiseToRupees, rupeesToPaise } from '@/domain/money';
import { formatBaseQuantity, fromBaseQuantity, getUnitShortLabel } from '@/domain/units';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Select } from '@/design/components/Select';
import { Badge } from '@/design/components/Badge';
import { SegmentedTabs } from '@/design/components/Tabs';
import { BottomSheet } from '@/design/components/BottomSheet';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

type PurchaseTab = 'suppliers' | 'orders' | 'grns' | 'rates';

export function PurchasesPage() {
  const session = useAuthStore((s) => s.session);
  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), []) ?? [];
  const pos = useLiveQuery(() => db.purchase_orders.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const grns = useLiveQuery(() => db.goods_receipts.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const [tab, setTab] = useState<PurchaseTab>('suppliers');
  const [rateComparison, setRateComparison] = useState<
    Awaited<ReturnType<typeof getSupplierRateComparison>>
  >([]);

  // Add Supplier
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supGstin, setSupGstin] = useState('');
  const [supOpening, setSupOpening] = useState('0');

  // Supplier Ledger & Pay
  const [activeSupplier, setActiveSupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE'>('UPI');
  const [payRef, setPayRef] = useState('');

  const supplierLedger =
    useLiveQuery(
      (): Promise<SupplierLedgerEntry[]> =>
        activeSupplier
          ? db.supplier_ledger
              .where('supplierId')
              .equals(activeSupplier.id)
              .reverse()
              .sortBy('createdAt')
          : Promise.resolve([]),
      [activeSupplier?.id],
      [] as SupplierLedgerEntry[],
    );

  // New PO
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poProductId, setPoProductId] = useState('');
  const [poQty, setPoQty] = useState('10');
  const [poRate, setPoRate] = useState('');
  const [poDraftItems, setPoDraftItems] = useState<
    Array<{ productId: string; productName: string; qty: number; rate: number; gst: number }>
  >([]);

  // Receive GRN
  const [grnModalOpen, setGrnModalOpen] = useState(false);
  const [grnSupplierId, setGrnSupplierId] = useState('');
  const [grnLinkedPo, setGrnLinkedPo] = useState<PurchaseOrder | null>(null);
  const [grnInvoiceNo, setGrnInvoiceNo] = useState('');
  const [grnPaidNow, setGrnPaidNow] = useState('0');
  const [grnLines, setGrnLines] = useState<
    Array<{
      productId: string;
      productName: string;
      qty: string;
      rate: string;
      gst: number;
      batch: string;
      expiry: string;
    }>
  >([]);

  useEffect(() => {
    if (tab === 'rates') {
      void getSupplierRateComparison().then(setRateComparison);
    }
  }, [tab, grns.length]);

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await createSupplier(
        {
          name: supName,
          phone: supPhone,
          address: supAddress,
          gstin: supGstin,
          openingBalanceRupees: Number.parseFloat(supOpening || '0'),
        },
        session,
      );
      setSupModalOpen(false);
      setSupName('');
      setSupPhone('');
      setSupAddress('');
      setSupGstin('');
      setSupOpening('0');
      toast.success('Supplier Added');
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !activeSupplier) return;
    try {
      await recordSupplierPayment(
        {
          supplierId: activeSupplier.id,
          amountPaise: rupeesToPaise(payAmount),
          paymentMode: payMode,
          referenceNumber: payRef,
        },
        session,
      );
      setPayAmount('');
      setPayRef('');
      toast.success('Supplier Payment Recorded');
    } catch (err) {
      toast.error('Payment failed', (err as Error).message);
    }
  };

  const handleAddPoLine = () => {
    const prod = products.find((p) => p.id === (poProductId || products[0]?.id));
    if (!prod) return;
    const qty = Number.parseFloat(poQty || '0');
    const rate = Number.parseFloat(poRate || String(paiseToRupees(prod.purchasePricePaise)));
    if (qty <= 0) return;
    setPoDraftItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        productName: prod.name,
        qty,
        rate,
        gst: prod.gstRatePercent,
      },
    ]);
    setPoRate('');
  };

  const handleSubmitPo = async () => {
    if (!session || poDraftItems.length === 0) return;
    const supId = poSupplierId || suppliers[0]?.id;
    if (!supId) {
      toast.error('Add a supplier first');
      return;
    }
    try {
      const res = await createPurchaseOrder(
        {
          supplierId: supId,
          items: poDraftItems.map((d) => ({
            productId: d.productId,
            orderedDisplayQty: d.qty,
            rateRupees: d.rate,
            gstRatePercent: d.gst,
          })),
        },
        session,
      );
      setPoDraftItems([]);
      setPoModalOpen(false);
      toast.success('Purchase Order Created', res.po.poNumber);
    } catch (err) {
      toast.error('PO failed', (err as Error).message);
    }
  };

  const openDirectGrn = () => {
    setGrnLinkedPo(null);
    setGrnSupplierId(suppliers[0]?.id ?? '');
    setGrnInvoiceNo('');
    setGrnPaidNow('0');
    const first = products[0];
    setGrnLines(
      first
        ? [
            {
              productId: first.id,
              productName: first.name,
              qty: '10',
              rate: String(paiseToRupees(first.purchasePricePaise)),
              gst: first.gstRatePercent,
              batch: '',
              expiry: '',
            },
          ]
        : [],
    );
    setGrnModalOpen(true);
  };

  const openGrnFromPo = async (po: PurchaseOrder) => {
    const items = await db.purchase_order_items.where('purchaseOrderId').equals(po.id).toArray();
    setGrnLinkedPo(po);
    setGrnSupplierId(po.supplierId);
    setGrnInvoiceNo('');
    setGrnPaidNow('0');
    setGrnLines(
      items.map((it) => {
        const remaining = Math.max(0, it.orderedQtyBase - it.receivedQtyBase);
        return {
          productId: it.productId,
          productName: it.productName,
          qty: String(fromBaseQuantity(remaining, it.unit)),
          rate: String(paiseToRupees(it.ratePaise)),
          gst: it.gstRatePercent,
          batch: '',
          expiry: '',
        };
      }),
    );
    setGrnModalOpen(true);
  };

  const handleSubmitGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      const grn = await receiveGoodsNote(
        {
          supplierId: grnSupplierId || suppliers[0]?.id || '',
          purchaseOrderId: grnLinkedPo?.id,
          invoiceNumber: grnInvoiceNo,
          paidAmountRupees: Number.parseFloat(grnPaidNow || '0'),
          items: grnLines.map((l) => ({
            productId: l.productId,
            receivedDisplayQty: Number.parseFloat(l.qty || '0'),
            rateRupees: Number.parseFloat(l.rate || '0'),
            gstRatePercent: l.gst,
            batchNumber: l.batch || undefined,
            expiryDate: l.expiry || undefined,
          })),
        },
        session,
      );
      setGrnModalOpen(false);
      toast.success('Stock Received (GRN)', `${grn.grnNumber} updated inventory & payable`);
    } catch (err) {
      toast.error('GRN failed', (err as Error).message);
    }
  };

  const liveActiveSupplier =
    suppliers.find((s) => s.id === activeSupplier?.id) ?? activeSupplier;

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">
            Suppliers &amp; Purchases
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Supplier dues, Purchase Orders, GRN stock receiving &amp; rate comparison
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setSupModalOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
            Supplier
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setPoSupplierId(suppliers[0]?.id ?? '');
              setPoProductId(products[0]?.id ?? '');
              setPoModalOpen(true);
            }}
            leftIcon={<ClipboardList className="h-4 w-4" />}
          >
            New PO
          </Button>
          <Button size="sm" onClick={openDirectGrn} leftIcon={<PackageCheck className="h-4 w-4" />}>
            Receive GRN
          </Button>
        </div>
      </motion.div>

      <SegmentedTabs
        layoutId="purchases-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'suppliers', label: 'Suppliers & Dues', icon: <Truck className="h-3.5 w-3.5" /> },
          { id: 'orders', label: 'Purchase Orders', badge: pos.length, icon: <ClipboardList className="h-3.5 w-3.5" /> },
          { id: 'grns', label: 'GRN History', badge: grns.length, icon: <PackageCheck className="h-3.5 w-3.5" /> },
          { id: 'rates', label: 'Rate Compare', icon: <GitCompare className="h-3.5 w-3.5" /> },
        ]}
      />

      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {suppliers.map((s) => (
            <Card key={s.id} interactive onClick={() => setActiveSupplier(s)} className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">{s.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {s.phone} {s.gstin ? `• GSTIN ${s.gstin}` : ''}
                  </p>
                </div>
                <Badge tone={s.outstandingBalancePaise > 0 ? 'warning' : 'success'}>
                  Payable {formatINR(s.outstandingBalancePaise)}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{s.address}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-2.5">
          {pos.length === 0 ? (
            <Card className="text-center py-8 text-xs text-[var(--text-muted)]">
              No Purchase Orders created yet.
            </Card>
          ) : (
            pos.map((po) => (
              <Card key={po.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{po.poNumber}</span>
                    <Badge tone={po.status === 'RECEIVED' ? 'success' : 'indigo'}>
                      {po.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {po.supplierName} • {po.orderDate}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-extrabold tabular-nums">
                    {formatINR(po.totalPaise)}
                  </span>
                  {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                    <Button size="sm" onClick={() => void openGrnFromPo(po)}>
                      Receive Stock
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'grns' && (
        <div className="space-y-2.5">
          {grns.length === 0 ? (
            <Card className="text-center py-8 text-xs text-[var(--text-muted)]">
              No Goods Receipts recorded yet.
            </Card>
          ) : (
            grns.map((g) => (
              <Card key={g.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold">{g.grnNumber}</span>
                    <p className="text-xs text-[var(--text-muted)]">
                      {g.supplierName} • {g.receivedDate}
                      {g.poNumber ? ` • Linked ${g.poNumber}` : ''}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-extrabold">{formatINR(g.totalPaise)}</p>
                    <p className="text-[11px] text-emerald-600">
                      Paid: {formatINR(g.paidAmountPaise)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.itemsSummary.map((it, i) => (
                    <Badge key={i} tone="neutral">
                      {it.productName} ({formatBaseQuantity(it.receivedQtyBase, 'piece')}) @{' '}
                      {formatINR(it.ratePaise)}
                    </Badge>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'rates' && (
        <div className="space-y-2.5">
          {rateComparison.length === 0 ? (
            <Card className="text-center py-8 text-xs text-[var(--text-muted)]">
              Receive GRNs from suppliers to compare historical procurement rates.
            </Card>
          ) : (
            rateComparison.map((rc) => (
              <Card key={rc.productId} className="space-y-2">
                <h3 className="text-sm font-bold">{rc.productName}</h3>
                <div className="space-y-1.5">
                  {rc.rates.map((r, idx) => (
                    <div
                      key={r.supplierId}
                      className="flex items-center justify-between rounded-xl bg-[var(--bg-app)] p-2.5 text-xs"
                    >
                      <span className="font-semibold">
                        {r.supplierName} {idx === 0 && <Badge tone="success">Lowest</Badge>}
                      </span>
                      <span className="font-extrabold tabular-nums">
                        {formatINR(r.lastRatePaise)}/{getUnitShortLabel(rc.unit)} ({r.lastReceivedDate})
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Supplier Ledger & Payment Sheet */}
      <BottomSheet
        open={Boolean(liveActiveSupplier)}
        onClose={() => setActiveSupplier(null)}
        title={liveActiveSupplier?.name ?? 'Supplier'}
        subtitle={`Payable Balance: ${formatINR(liveActiveSupplier?.outstandingBalancePaise ?? 0)}`}
        maxWidthClass="sm:max-w-xl"
      >
        {liveActiveSupplier && (
          <div className="space-y-4">
            <form
              onSubmit={handlePaySupplier}
              className="rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.04] p-3.5 space-y-2.5"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5" /> Pay Supplier Dues
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Amount (₹)"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
                <select
                  value={payMode}
                  onChange={(e) =>
                    setPayMode(e.target.value as 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE')
                  }
                  className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-bold"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank NEFT/IMPS</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
                <Button type="submit">Pay</Button>
              </div>
              <Input
                placeholder="UTR / Reference No (optional)"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {supplierLedger.map((e) => (
                <div
                  key={e.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold">{e.entryType.replace(/_/g, ' ')}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {new Date(e.createdAt).toLocaleDateString('en-IN')} • {e.notes}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p
                      className={`font-extrabold ${
                        e.direction === 'CREDIT' ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {e.direction === 'CREDIT' ? '+' : '-'}
                      {formatINR(e.amountPaise)}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      Bal: {formatINR(e.balanceAfterPaise)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Add Supplier Sheet */}
      <BottomSheet
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title="Add Supplier"
      >
        <form onSubmit={handleAddSupplier} className="space-y-3">
          <Input label="Supplier Name *" value={supName} onChange={(e) => setSupName(e.target.value)} required />
          <Input label="Phone *" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} required />
          <Input label="Address *" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2.5">
            <Input label="GSTIN" value={supGstin} onChange={(e) => setSupGstin(e.target.value.toUpperCase())} />
            <Input label="Opening Payable (₹)" type="number" value={supOpening} onChange={(e) => setSupOpening(e.target.value)} />
          </div>
          <Button type="submit" size="lg" className="w-full">
            Save Supplier
          </Button>
        </form>
      </BottomSheet>

      {/* New Purchase Order Sheet */}
      <BottomSheet
        open={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        title="Create Purchase Order"
        maxWidthClass="sm:max-w-xl"
      >
        <div className="space-y-3.5">
          <Select
            label="Supplier"
            value={poSupplierId}
            onChange={(e) => setPoSupplierId(e.target.value)}
            options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
          />
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2.5">
            <Select
              label="Product"
              value={poProductId}
              onChange={(e) => setPoProductId(e.target.value)}
              options={products.map((p) => ({
                value: p.id,
                label: `${p.name} (${getUnitShortLabel(p.unit)})`,
              }))}
            />
            <div className="grid grid-cols-3 gap-2">
              <Input label="Qty" type="number" step="any" value={poQty} onChange={(e) => setPoQty(e.target.value)} />
              <Input label="Rate (₹)" type="number" step="0.01" placeholder="Auto" value={poRate} onChange={(e) => setPoRate(e.target.value)} />
              <div className="flex items-end">
                <Button type="button" variant="secondary" onClick={handleAddPoLine} className="w-full">
                  Add Line
                </Button>
              </div>
            </div>
          </div>

          {poDraftItems.length > 0 && (
            <div className="space-y-1.5">
              {poDraftItems.map((d, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 flex justify-between text-xs"
                >
                  <span className="font-bold">{d.productName}</span>
                  <span>
                    {d.qty} × ₹{d.rate} (+{d.gst}% GST)
                  </span>
                </div>
              ))}
            </div>
          )}

          <Button size="lg" onClick={() => void handleSubmitPo()} className="w-full">
            Save Purchase Order ({poDraftItems.length} items)
          </Button>
        </div>
      </BottomSheet>

      {/* Receive GRN Sheet */}
      <BottomSheet
        open={grnModalOpen}
        onClose={() => setGrnModalOpen(false)}
        title={grnLinkedPo ? `Receive Stock • ${grnLinkedPo.poNumber}` : 'Receive Goods (GRN)'}
        subtitle="Verify quantities, purchase rates, batches & update inventory"
        maxWidthClass="sm:max-w-2xl"
      >
        <form onSubmit={handleSubmitGrn} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Select
              label="Supplier"
              value={grnSupplierId}
              onChange={(e) => setGrnSupplierId(e.target.value)}
              options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
            />
            <Input
              label="Supplier Invoice No"
              value={grnInvoiceNo}
              onChange={(e) => setGrnInvoiceNo(e.target.value)}
            />
            <Input
              label="Paid Now (₹)"
              type="number"
              step="0.01"
              value={grnPaidNow}
              onChange={(e) => setGrnPaidNow(e.target.value)}
            />
          </div>

          {!grnLinkedPo && (
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const first = products[0];
                  if (!first) return;
                  setGrnLines((prev) => [
                    ...prev,
                    {
                      productId: first.id,
                      productName: first.name,
                      qty: '10',
                      rate: String(paiseToRupees(first.purchasePricePaise)),
                      gst: first.gstRatePercent,
                      batch: '',
                      expiry: '',
                    },
                  ]);
                }}
              >
                + Add Item Row
              </Button>
            </div>
          )}

          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {grnLines.map((line, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2"
              >
                <Select
                  label="Product"
                  value={line.productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    if (!p) return;
                    setGrnLines((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx
                          ? {
                              ...row,
                              productId: p.id,
                              productName: p.name,
                              rate: String(paiseToRupees(p.purchasePricePaise)),
                              gst: p.gstRatePercent,
                            }
                          : row,
                      ),
                    );
                  }}
                  options={products.map((p) => ({
                    value: p.id,
                    label: `${p.name} (${getUnitShortLabel(p.unit)})`,
                  }))}
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Input
                    label="Qty"
                    type="number"
                    step="any"
                    value={line.qty}
                    onChange={(e) =>
                      setGrnLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)),
                      )
                    }
                  />
                  <Input
                    label="Rate (₹)"
                    type="number"
                    step="0.01"
                    value={line.rate}
                    onChange={(e) =>
                      setGrnLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r)),
                      )
                    }
                  />
                  <Input
                    label="Batch"
                    value={line.batch}
                    onChange={(e) =>
                      setGrnLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, batch: e.target.value } : r)),
                      )
                    }
                  />
                  <Input
                    label="Expiry"
                    type="date"
                    value={line.expiry}
                    onChange={(e) =>
                      setGrnLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, expiry: e.target.value } : r)),
                      )
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          <Button type="submit" size="lg" variant="success" className="w-full">
            Verify &amp; Post GRN to Stock
          </Button>
        </form>
      </BottomSheet>
    </motion.div>
  );
}
