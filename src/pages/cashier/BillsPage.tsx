import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  PauseCircle,
  PlayCircle,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { db, todayDateStr } from '@/db/database';
import type { Bill, BillItem } from '@/db/schema';
import { useCartStore } from '@/store/useCartStore';
import { toast } from '@/store/useUIStore';
import { formatINR } from '@/domain/money';
import { Card } from '@/design/components/Card';
import { Input } from '@/design/components/Input';
import { Badge } from '@/design/components/Badge';
import { Button } from '@/design/components/Button';
import { SegmentedTabs } from '@/design/components/Tabs';
import { EmptyState } from '@/design/components/EmptyState';
import { ReceiptPreviewSheet } from '@/components/ReceiptPreviewSheet';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function BillsPage() {
  const navigate = useNavigate();
  const loadHeldBill = useCartStore((s) => s.loadHeldBill);
  const today = todayDateStr();

  const bills = useLiveQuery(() => db.bills.orderBy('billDate').reverse().toArray(), []) ?? [];
  const heldBills = useLiveQuery(() => db.held_bills.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;

  const [tab, setTab] = useState<'TODAY' | 'ALL' | 'HELD'>('TODAY');
  const [query, setQuery] = useState('');
  const [previewData, setPreviewData] = useState<{ bill: Bill; items: BillItem[] } | null>(null);

  const visibleBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bills.filter((b) => {
      if (tab === 'TODAY' && b.billDate.slice(0, 10) !== today) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q) ||
        (b.customerName ?? '').toLowerCase().includes(q) ||
        (b.customerPhone ?? '').includes(q)
      );
    });
  }, [bills, tab, today, query]);

  const handleOpenReceipt = async (bill: Bill) => {
    const items = await db.bill_items.where('billId').equals(bill.id).toArray();
    setPreviewData({ bill, items });
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Bills &amp; Receipts</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Today&apos;s bills, historical search, reprints &amp; parked bills
          </p>
        </div>

        <SegmentedTabs
          layoutId="bills-page-tabs"
          value={tab}
          onChange={setTab}
          options={[
            {
              id: 'TODAY',
              label: "Today's",
              badge: bills.filter((b) => b.billDate.slice(0, 10) === today).length,
            },
            { id: 'ALL', label: 'All History', badge: bills.length },
            { id: 'HELD', label: 'Held', badge: heldBills.length },
          ]}
        />
      </motion.div>

      {tab !== 'HELD' && (
        <motion.div variants={staggerItemVariants}>
          <Input
            placeholder="Search by bill number, customer name or phone..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </motion.div>
      )}

      {tab === 'HELD' ? (
        heldBills.length === 0 ? (
          <EmptyState
            icon={<PauseCircle className="h-7 w-7" />}
            title="No Held Bills"
            description="Park any in-progress cart from POS Billing to resume it later."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {heldBills.map((hb) => (
              <Card key={hb.id} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    {hb.holdCode} • {hb.label}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {hb.items.length} items • Held by {hb.heldByName}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      loadHeldBill(hb);
                      toast.info('Resumed Bill', hb.holdCode);
                      navigate('/cashier/billing');
                    }}
                    leftIcon={<PlayCircle className="h-3.5 w-3.5" />}
                  >
                    Resume
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => void db.held_bills.delete(hb.id)}
                    aria-label="Delete held bill"
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : visibleBills.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-7 w-7" />}
          title="No Bills Found"
          description="Completed sales appear here immediately for thermal reprinting and returns."
        />
      ) : (
        <div className="space-y-2.5">
          {visibleBills.map((bill) => (
            <Card key={bill.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-[var(--text-primary)]">
                    {bill.billNumber}
                  </span>
                  <Badge tone="blue">{bill.paymentMode}</Badge>
                  {bill.status !== 'COMPLETED' && (
                    <Badge tone="warning">{bill.status.replace('_', ' ')}</Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {bill.customerName ?? 'Walk-in Customer'} • {bill.itemCount}{' '}
                  {bill.itemCount === 1 ? 'item' : 'items'} •{' '}
                  {new Date(bill.billDate).toLocaleString('en-IN')}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3">
                <p className="text-base font-extrabold text-[var(--text-primary)] tabular-nums">
                  {formatINR(bill.grandTotalPaise)}
                </p>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleOpenReceipt(bill)}
                    leftIcon={<Printer className="h-3.5 w-3.5" />}
                  >
                    Receipt
                  </Button>
                  {bill.status !== 'FULL_RETURN' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigate(`/cashier/returns?billId=${bill.id}`)}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    >
                      Return
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ReceiptPreviewSheet
        open={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        bill={previewData?.bill ?? null}
        items={previewData?.items ?? []}
        store={storeProfile}
      />
    </motion.div>
  );
}
