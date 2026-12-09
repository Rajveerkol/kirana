import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { db, todayDateStr } from '@/db/database';
import {
  computeInventoryValuation,
  computeSalesAnalytics,
  detectDeadStockProducts,
  sumCustomerUdhaar,
  sumSupplierDues,
} from '@/services/analyticsService';
import { formatINR } from '@/domain/money';
import { formatBaseQuantity } from '@/domain/units';
import { downloadTextFile, exportTabularReportPdf, generateCsvContent } from '@/domain/exports';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Badge } from '@/design/components/Badge';
import { SegmentedTabs } from '@/design/components/Tabs';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

type ReportTab = 'sales' | 'profit' | 'gst' | 'inventory';

export function ReportsPage() {
  const today = todayDateStr();
  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'custom'>('today');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [tab, setTab] = useState<ReportTab>('sales');

  const bills = useLiveQuery(() => db.bills.toArray(), []) ?? [];
  const billItems = useLiveQuery(() => db.bill_items.toArray(), []) ?? [];
  const returns = useLiveQuery(() => db.returns.toArray(), []) ?? [];
  const expenses = useLiveQuery(() => db.expenses.toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;

  const range = useMemo(() => {
    const now = new Date();
    if (preset === 'today') return { startDate: today, endDate: today };
    if (preset === 'week') {
      const start = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
      return { startDate: start, endDate: today };
    }
    if (preset === 'month') {
      const start = `${today.slice(0, 8)}01`;
      return { startDate: start, endDate: today };
    }
    return { startDate: customStart, endDate: customEnd };
  }, [preset, today, customStart, customEnd]);

  const analytics = useMemo(
    () => computeSalesAnalytics({ bills, billItems, returns, expenses, range }),
    [bills, billItems, returns, expenses, range],
  );
  const valuation = useMemo(() => computeInventoryValuation(products), [products]);
  const deadStock = useMemo(() => detectDeadStockProducts(products, billItems, 30), [products, billItems]);
  const totalUdhaarPaise = useMemo(() => sumCustomerUdhaar(customers), [customers]);
  const totalSupplierDuesPaise = useMemo(() => sumSupplierDues(suppliers), [suppliers]);

  const handleExportCsv = () => {
    if (tab === 'gst') {
      const csv = generateCsvContent(
        ['GST Slab %', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Invoice Value'],
        analytics.gstBySlab.map((g) => [
          `${g.gstRatePercent}%`,
          (g.taxablePaise / 100).toFixed(2),
          (g.cgstPaise / 100).toFixed(2),
          (g.sgstPaise / 100).toFixed(2),
          (g.igstPaise / 100).toFixed(2),
          (g.totalTaxPaise / 100).toFixed(2),
          (g.totalAmountPaise / 100).toFixed(2),
        ]),
      );
      downloadTextFile(`gstr1-prep-summary-${range.startDate}.csv`, csv);
      return;
    }

    const csv = generateCsvContent(
      ['Product', 'Revenue (INR)', 'Profit (INR)'],
      analytics.topProducts.map((p) => [
        p.productName,
        (p.revenuePaise / 100).toFixed(2),
        (p.profitPaise / 100).toFixed(2),
      ]),
    );
    downloadTextFile(`product-profit-${range.startDate}.csv`, csv);
  };

  const handleExportPdf = () => {
    exportTabularReportPdf({
      title: tab === 'gst' ? 'GST & GSTR-1 Preparation Summary' : 'Sales & Profit Summary',
      subtitle: `Period: ${range.startDate} to ${range.endDate}`,
      storeName: storeProfile?.storeName ?? 'KIRANA OS',
      headers: ['Metric', 'Value'],
      rows: [
        ['Total Bills', String(analytics.totalBills)],
        ['Net Sales', formatINR(analytics.netSalesPaise)],
        ['COGS (Cost of Goods)', formatINR(analytics.grossCostPaise)],
        ['Gross Profit', formatINR(analytics.grossProfitPaise)],
        ['Expenses', formatINR(analytics.totalExpensesPaise)],
        ['Net Profit', formatINR(analytics.netProfitPaise)],
        ['Total GST Collected', formatINR(analytics.totalTaxPaise)],
        ['Stock Valuation (Cost)', formatINR(valuation.totalCostValuationPaise)],
        ['Pending Customer Udhaar', formatINR(totalUdhaarPaise)],
        ['Pending Supplier Dues', formatINR(totalSupplierDuesPaise)],
      ],
      filename: `kirana-report-${range.startDate}.pdf`,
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
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">
            Analytics &amp; GST Reports
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Computed from local IndexedDB records • No fake projections
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={handleExportCsv} leftIcon={<FileSpreadsheet className="h-4 w-4" />}>
            CSV
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportPdf} leftIcon={<Download className="h-4 w-4" />}>
            PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>
            Print
          </Button>
        </div>
      </motion.div>

      <div className="flex flex-wrap items-center gap-2">
        {(['today', 'week', 'month', 'custom'] as const).map((p) => (
          <Button
            key={p}
            size="sm"
            variant={preset === p ? 'primary' : 'outline'}
            onClick={() => setPreset(p)}
          >
            {p === 'today' ? 'Today' : p === 'week' ? 'Last 7 Days' : p === 'month' ? 'This Month' : 'Custom'}
          </Button>
        ))}
        {preset === 'custom' && (
          <div className="flex gap-2">
            <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
            <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </div>
        )}
      </div>

      <SegmentedTabs
        layoutId="manager-reports-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'sales', label: 'Sales' },
          { id: 'profit', label: 'Gross & Net Profit' },
          { id: 'gst', label: 'GST / GSTR-1 Prep' },
          { id: 'inventory', label: 'Stock & Dead Stock' },
        ]}
      />

      {tab === 'sales' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Net Sales</p>
              <p className="text-2xl font-extrabold mt-1 tabular-nums">
                <AnimatedNumber value={analytics.netSalesPaise} format="inr" />
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Total Bills</p>
              <p className="text-2xl font-extrabold mt-1 tabular-nums">{analytics.totalBills}</p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Customer Udhaar</p>
              <p className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
                {formatINR(totalUdhaarPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Supplier Dues</p>
              <p className="text-2xl font-extrabold text-red-500 mt-1 tabular-nums">
                {formatINR(totalSupplierDuesPaise)}
              </p>
            </Card>
          </div>

          <Card>
            <h2 className="text-sm font-bold mb-3">Payment Mode Breakdown</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.paymentBreakdown}>
                  <XAxis dataKey="mode" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip formatter={(val) => `₹${val}`} />
                  <Bar
                    dataKey="amountRupees"
                    fill="#4f46e5"
                    radius={[8, 8, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {tab === 'profit' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Net Sales</p>
              <p className="text-xl font-extrabold mt-1 tabular-nums">
                {formatINR(analytics.netSalesPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Gross Profit</p>
              <p className="text-xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                {formatINR(analytics.grossProfitPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Expenses</p>
              <p className="text-xl font-extrabold text-amber-600 mt-1 tabular-nums">
                {formatINR(analytics.totalExpensesPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Net Profit</p>
              <p
                className={`text-xl font-extrabold mt-1 tabular-nums ${
                  analytics.netProfitPaise >= 0 ? 'text-emerald-600' : 'text-red-500'
                }`}
              >
                {formatINR(analytics.netProfitPaise)}
              </p>
            </Card>
          </div>

          <Card className="space-y-2.5">
            <h2 className="text-sm font-bold">Product-Wise Profit Breakdown</h2>
            {analytics.topProducts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">No sales data in period.</p>
            ) : (
              analytics.topProducts.map((p) => (
                <div
                  key={p.productId}
                  className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 flex items-center justify-between text-xs"
                >
                  <span className="font-bold">{p.productName}</span>
                  <div className="text-right tabular-nums">
                    <span className="text-[var(--text-muted)] mr-3">
                      Rev {formatINR(p.revenuePaise)}
                    </span>
                    <span className="font-extrabold text-emerald-600">
                      Profit {formatINR(p.profitPaise)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === 'gst' && (
        <div className="space-y-4">
          <Card className="border-indigo-500/20 bg-indigo-500/[0.04] text-xs text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">GSTR-1 Preparation Summary:</strong>{' '}
            Local tax calculation helper for accountant/portal filing. Does not claim automatic statutory filing or e-invoice IRP submission.
          </Card>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Taxable Value</p>
              <p className="text-xl font-extrabold mt-1 tabular-nums">
                {formatINR(analytics.taxablePaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">CGST</p>
              <p className="text-xl font-extrabold mt-1 tabular-nums">
                {formatINR(analytics.cgstPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">SGST</p>
              <p className="text-xl font-extrabold mt-1 tabular-nums">
                {formatINR(analytics.sgstPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">IGST</p>
              <p className="text-xl font-extrabold mt-1 tabular-nums">
                {formatINR(analytics.igstPaise)}
              </p>
            </Card>
          </div>

          <Card className="space-y-2">
            <h2 className="text-sm font-bold">GST Slab Summary</h2>
            {analytics.gstBySlab.map((g) => (
              <div
                key={g.gstRatePercent}
                className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <Badge tone="indigo">{g.gstRatePercent}% GST Slab</Badge>
                <div className="flex flex-wrap gap-3 tabular-nums">
                  <span>Taxable: {formatINR(g.taxablePaise)}</span>
                  <span>CGST: {formatINR(g.cgstPaise)}</span>
                  <span>SGST: {formatINR(g.sgstPaise)}</span>
                  <span>IGST: {formatINR(g.igstPaise)}</span>
                  <span className="font-extrabold">Total: {formatINR(g.totalAmountPaise)}</span>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Stock Value (Cost)</p>
              <p className="text-2xl font-extrabold mt-1 tabular-nums">
                {formatINR(valuation.totalCostValuationPaise)}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-[var(--text-muted)]">Stock Value (Retail)</p>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                {formatINR(valuation.totalRetailValuationPaise)}
              </p>
            </Card>
          </div>

          <Card className="space-y-2">
            <h2 className="text-sm font-bold">
              Dead Stock (Zero Sales in Last 30 Days • {deadStock.length} items)
            </h2>
            {deadStock.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3 flex items-center justify-between text-xs"
              >
                <span className="font-bold">{p.name}</span>
                <span className="tabular-nums text-[var(--text-muted)]">
                  Stock: {formatBaseQuantity(p.currentStockBase, p.unit)}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </motion.div>
  );
}
