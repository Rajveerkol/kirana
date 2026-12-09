import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { RotateCcw, Search } from 'lucide-react';
import { db } from '@/db/database';
import type { Bill, BillItem } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import { processBillReturn } from '@/services/billingService';
import { formatINR } from '@/domain/money';
import { formatBaseQuantity } from '@/domain/units';
import { Card } from '@/design/components/Card';
import { Input } from '@/design/components/Input';
import { Button } from '@/design/components/Button';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { EmptyState } from '@/design/components/EmptyState';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function ReturnsPage() {
  const [searchParams] = useSearchParams();
  const session = useAuthStore((s) => s.session);

  const bills = useLiveQuery(() => db.bills.orderBy('billDate').reverse().toArray(), []) ?? [];
  const returnsHistory = useLiveQuery(() => db.returns.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const [query, setQuery] = useState('');
  const [activeBill, setActiveBill] = useState<Bill | null>(null);
  const [billItems, setBillItems] = useState<BillItem[]>([]);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [restockMap, setRestockMap] = useState<Record<string, boolean>>({});
  const [refundMode, setRefundMode] = useState<'CASH' | 'UPI' | 'KHATA_REVERSAL'>('CASH');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openBillForReturn = async (bill: Bill) => {
    const items = await db.bill_items.where('billId').equals(bill.id).toArray();
    const qtyInit: Record<string, number> = {};
    const restockInit: Record<string, boolean> = {};
    items.forEach((it) => {
      qtyInit[it.id] = 0;
      restockInit[it.id] = true;
    });
    setActiveBill(bill);
    setBillItems(items);
    setReturnQtyMap(qtyInit);
    setRestockMap(restockInit);
    setRefundMode(bill.paidKhataPaise > 0 && bill.customerId ? 'KHATA_REVERSAL' : 'CASH');
    setReason('');
  };

  useEffect(() => {
    const billId = searchParams.get('billId');
    if (billId && bills.length > 0) {
      const target = bills.find((b) => b.id === billId);
      if (target) void openBillForReturn(target);
    }
  }, [searchParams, bills]);

  const matchingBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bills
      .filter((b) => b.status !== 'FULL_RETURN')
      .filter((b) => {
        if (!q) return true;
        return (
          b.billNumber.toLowerCase().includes(q) ||
          (b.customerName ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [bills, query]);

  const estimatedRefundPaise = useMemo(() => {
    return billItems.reduce((acc, bi) => {
      const q = returnQtyMap[bi.id] ?? 0;
      if (q <= 0 || bi.quantityBase <= 0) return acc;
      return acc + Math.round((bi.lineTotalPaise * q) / bi.quantityBase);
    }, 0);
  }, [billItems, returnQtyMap]);

  const handleReturnFullBill = () => {
    const next: Record<string, number> = {};
    billItems.forEach((bi) => {
      next[bi.id] = Math.max(0, bi.quantityBase - bi.returnedQtyBase);
    });
    setReturnQtyMap(next);
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !activeBill) return;
    setSubmitting(true);
    try {
      const rec = await processBillReturn(
        {
          billId: activeBill.id,
          itemsToReturn: billItems.map((bi) => ({
            billItemId: bi.id,
            quantityBase: returnQtyMap[bi.id] ?? 0,
            restock: restockMap[bi.id] ?? true,
          })),
          refundMode,
          reason,
        },
        session,
      );
      setActiveBill(null);
      toast.success('Return Processed', `${rec.returnNumber} • Refunded ${formatINR(rec.totalRefundPaise)}`);
    } catch (err) {
      toast.error('Return failed', (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      <motion.div variants={staggerItemVariants}>
        <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Returns &amp; Refunds</h1>
        <p className="text-xs text-[var(--text-muted)]">
          Full or item-level returns with atomic inventory &amp; Khata reversal
        </p>
      </motion.div>

      <motion.div variants={staggerItemVariants}>
        <Input
          placeholder="Find bill by number or customer name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Select Bill to Return</h2>
          {matchingBills.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">No eligible bills found.</p>
          ) : (
            <div className="space-y-2">
              {matchingBills.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">{b.billNumber}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {b.customerName ?? 'Walk-in'} • {formatINR(b.grandTotalPaise)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void openBillForReturn(b)}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  >
                    Process Return
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Recent Return Logs ({returnsHistory.length})
          </h2>
          {returnsHistory.length === 0 ? (
            <EmptyState
              icon={<RotateCcw className="h-6 w-6" />}
              title="No Returns Recorded"
              description="Processed full or partial returns appear here with refund details."
            />
          ) : (
            <div className="space-y-2">
              {returnsHistory.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        {r.returnNumber}
                      </span>
                      <Badge tone="warning">{r.refundMode.replace('_', ' ')}</Badge>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Bill {r.billNumber} • {r.reason}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold text-red-600 dark:text-red-400 tabular-nums">
                    -{formatINR(r.totalRefundPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <BottomSheet
        open={Boolean(activeBill)}
        onClose={() => setActiveBill(null)}
        title={`Return Items • ${activeBill?.billNumber ?? ''}`}
        subtitle="Select item quantities & refund mode"
        maxWidthClass="sm:max-w-xl"
      >
        {activeBill && (
          <form onSubmit={handleSubmitReturn} className="space-y-4">
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="secondary" onClick={handleReturnFullBill}>
                Select All Remaining Items
              </Button>
            </div>

            <div className="space-y-2.5">
              {billItems.map((bi) => {
                const maxQty = Math.max(0, bi.quantityBase - bi.returnedQtyBase);
                return (
                  <div
                    key={bi.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[var(--text-primary)]">{bi.productName}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Returnable: {formatBaseQuantity(maxQty, bi.unit)} • Paid{' '}
                          {formatINR(bi.lineTotalPaise)}
                        </p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={maxQty}
                        value={returnQtyMap[bi.id] ?? 0}
                        onChange={(e) =>
                          setReturnQtyMap((prev) => ({
                            ...prev,
                            [bi.id]: Math.min(maxQty, Math.max(0, Number.parseInt(e.target.value || '0', 10))),
                          }))
                        }
                        className="w-24 min-h-[38px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-right text-xs font-bold tabular-nums"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restockMap[bi.id] ?? true}
                        onChange={(e) =>
                          setRestockMap((prev) => ({ ...prev, [bi.id]: e.target.checked }))
                        }
                      />
                      Add returned quantity back to sellable inventory
                    </label>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Refund Mode
                </label>
                <select
                  value={refundMode}
                  onChange={(e) =>
                    setRefundMode(e.target.value as 'CASH' | 'UPI' | 'KHATA_REVERSAL')
                  }
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold"
                >
                  <option value="CASH">Cash Refund</option>
                  <option value="UPI">UPI Refund</option>
                  {activeBill.customerId && (
                    <option value="KHATA_REVERSAL">Khata Balance Reversal</option>
                  )}
                </select>
              </div>
              <Input
                label="Return Reason *"
                placeholder="e.g. Damaged pack / Wrong item"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 flex items-center justify-between">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                Total Refund Amount
              </span>
              <span className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums">
                {formatINR(estimatedRefundPaise)}
              </span>
            </div>

            <Button type="submit" variant="danger" size="lg" loading={submitting} className="w-full">
              Confirm Return &amp; Refund {formatINR(estimatedRefundPaise)}
            </Button>
          </form>
        )}
      </BottomSheet>
    </motion.div>
  );
}
