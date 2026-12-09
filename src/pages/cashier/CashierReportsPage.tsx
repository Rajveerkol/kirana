import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { db, todayDateStr } from '@/db/database';
import { computeSalesAnalytics } from '@/services/analyticsService';
import { formatINR } from '@/domain/money';
import { downloadTextFile, exportTabularReportPdf, generateCsvContent } from '@/domain/exports';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function CashierReportsPage() {
  const today = todayDateStr();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const bills = useLiveQuery(() => db.bills.toArray(), []) ?? [];
  const billItems = useLiveQuery(() => db.bill_items.toArray(), []) ?? [];
  const returns = useLiveQuery(() => db.returns.toArray(), []) ?? [];
  const expenses = useLiveQuery(() => db.expenses.toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;

  const analytics = useMemo(
    () =>
      computeSalesAnalytics({
        bills,
        billItems,
        returns,
        expenses,
        range: { startDate, endDate },
      }),
    [bills, billItems, returns, expenses, startDate, endDate],
  );

  const handleExportCsv = () => {
    const filtered = bills.filter(
      (b) => b.billDate.slice(0, 10) >= startDate && b.billDate.slice(0, 10) <= endDate,
    );
    const csv = generateCsvContent(
      ['Bill No', 'Date', 'Customer', 'Mode', 'Subtotal', 'Tax', 'Grand Total', 'Status'],
      filtered.map((b) => [
        b.billNumber,
        b.billDate,
        b.customerName ?? 'Walk-in',
        b.paymentMode,
        (b.subtotalPaise / 100).toFixed(2),
        (b.totalTaxPaise / 100).toFixed(2),
        (b.grandTotalPaise / 100).toFixed(2),
        b.status,
      ]),
    );
    downloadTextFile(`cashier-sales-${startDate}-to-${endDate}.csv`, csv);
  };

  const handleExportPdf = () => {
    exportTabularReportPdf({
      title: 'Cashier Sales Summary',
      subtitle: `${startDate} to ${endDate}`,
      storeName: storeProfile?.storeName ?? 'KIRANA OS',
      headers: ['Metric', 'Amount'],
      rows: [
        ['Total Bills', String(analytics.totalBills)],
        ['Gross Sales', formatINR(analytics.totalRevenuePaise)],
        ['Cash Sales', formatINR(analytics.cashSalesPaise)],
        ['UPI Sales', formatINR(analytics.upiSalesPaise)],
        ['Card Sales', formatINR(analytics.cardSalesPaise)],
        ['Khata Credit Sales', formatINR(analytics.khataSalesPaise)],
        ['Returns / Refunds', formatINR(analytics.totalReturnsPaise)],
        ['Net Sales', formatINR(analytics.netSalesPaise)],
      ],
      filename: `cashier-report-${startDate}.pdf`,
    });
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
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Cashier Sales Report</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Shift collections, payment mode totals &amp; exports
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv} leftIcon={<FileSpreadsheet className="h-4 w-4" />}>
            CSV
          </Button>
          <Button size="sm" onClick={handleExportPdf} leftIcon={<Download className="h-4 w-4" />}>
            PDF
          </Button>
        </div>
      </motion.div>

      <motion.div variants={staggerItemVariants} className="grid grid-cols-2 gap-3 max-w-md">
        <Input label="From Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <Input label="To Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </motion.div>

      <motion.div variants={staggerItemVariants} className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs text-[var(--text-muted)]">Net Sales</p>
          <p className="text-2xl font-extrabold mt-1 tabular-nums">
            <AnimatedNumber value={analytics.netSalesPaise} format="inr" />
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[var(--text-muted)]">Cash</p>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
            <AnimatedNumber value={analytics.cashSalesPaise} format="inr" />
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[var(--text-muted)]">UPI</p>
          <p className="text-2xl font-extrabold text-blue-600 mt-1 tabular-nums">
            <AnimatedNumber value={analytics.upiSalesPaise} format="inr" />
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[var(--text-muted)]">Khata Credit</p>
          <p className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
            <AnimatedNumber value={analytics.khataSalesPaise} format="inr" />
          </p>
        </Card>
      </motion.div>

      <Card>
        <h2 className="text-sm font-bold text-[var(--text-primary)] mb-3">
          Top Selling Products ({startDate} – {endDate})
        </h2>
        {analytics.topProducts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-6 text-center">No sales in selected date range.</p>
        ) : (
          <div className="space-y-2">
            {analytics.topProducts.slice(0, 10).map((p) => (
              <div
                key={p.productId}
                className="flex items-center justify-between rounded-xl bg-[var(--bg-app)] p-3 border border-[var(--border-subtle)] text-xs"
              >
                <span className="font-bold text-[var(--text-primary)]">{p.productName}</span>
                <span className="font-extrabold tabular-nums">{formatINR(p.revenuePaise)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </motion.div>
  );
}
