import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  BookOpen,
  IndianRupee,
  Receipt,
  ScanBarcode,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Vault,
  Wallet,
} from 'lucide-react';
import { db, todayDateStr } from '@/db/database';
import { computeSalesAnalytics, sumCustomerUdhaar } from '@/services/analyticsService';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Badge } from '@/design/components/Badge';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';
import { formatINR } from '@/domain/money';

const CHART_COLORS = ['#4f46e5', '#059669', '#2563eb', '#d97706'];

export function CashierDashboard() {
  const navigate = useNavigate();
  const today = todayDateStr();

  const bills = useLiveQuery(() => db.bills.toArray(), []) ?? [];
  const billItems = useLiveQuery(() => db.bill_items.toArray(), []) ?? [];
  const returns = useLiveQuery(() => db.returns.toArray(), []) ?? [];
  const expenses = useLiveQuery(() => db.expenses.toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const heldBillsCount = useLiveQuery(() => db.held_bills.count(), []) ?? 0;

  const analytics = useMemo(
    () =>
      computeSalesAnalytics({
        bills,
        billItems,
        returns,
        expenses,
        range: { startDate: today, endDate: today },
      }),
    [bills, billItems, returns, expenses, today],
  );

  const pendingUdhaarPaise = useMemo(() => sumCustomerUdhaar(customers), [customers]);

  const recentBills = useMemo(
    () => [...bills].sort((a, b) => b.billDate.localeCompare(a.billDate)).slice(0, 6),
    [bills],
  );

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      {/* Hero Quick Action Strip */}
      <motion.div
        variants={staggerItemVariants}
        className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-900 to-blue-800 text-white p-5 sm:p-6 shadow-[var(--shadow-elevated)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-widest text-indigo-200">
            Today&apos;s Counter Pulse • {today}
          </span>
          <div className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
            <AnimatedNumber value={analytics.totalRevenuePaise} format="inr" />
          </div>
          <p className="text-xs sm:text-sm text-indigo-100/80">
            {analytics.totalBills} bills completed • Avg bill{' '}
            <span className="font-bold text-white">{formatINR(analytics.avgBillValuePaise)}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex gap-2.5">
          <Button
            onClick={() => navigate('/cashier/billing')}
            leftIcon={<ShoppingBag className="h-4 w-4" />}
            className="bg-white text-slate-900 hover:bg-indigo-50 shadow-none border-0"
          >
            New Bill
          </Button>
          <Button
            variant="secondary"
            onClick={() => navigate('/cashier/billing?scan=1')}
            leftIcon={<ScanBarcode className="h-4 w-4" />}
            className="bg-white/15 text-white hover:bg-white/25 border-white/20"
          >
            Scan Item
          </Button>
        </div>
      </motion.div>

      {/* Primary KPI Grid */}
      <motion.div
        variants={staggerItemVariants}
        className="grid grid-cols-2 lg:grid-cols-5 gap-3"
      >
        <Card interactive onClick={() => navigate('/cashier/bills')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Total Bills</span>
            <Receipt className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-extrabold text-[var(--text-primary)] mt-1.5 tabular-nums">
            <AnimatedNumber value={analytics.totalBills} />
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {heldBillsCount} held bills parked
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/cashier/cash-drawer')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Cash Collected</span>
            <Wallet className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1.5 tabular-nums">
            <AnimatedNumber value={analytics.cashSalesPaise} format="inr" compact />
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Drawer cash inflow</p>
        </Card>

        <Card>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">UPI Collected</span>
            <Smartphone className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1.5 tabular-nums">
            <AnimatedNumber value={analytics.upiSalesPaise} format="inr" compact />
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Digital instant pay</p>
        </Card>

        <Card interactive onClick={() => navigate('/cashier/khata')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Pending Udhaar</span>
            <BookOpen className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1.5 tabular-nums">
            <AnimatedNumber value={pendingUdhaarPaise} format="inr" compact />
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Across customer ledgers</p>
        </Card>

        <Card className="col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Avg Bill Value</span>
            <TrendingUp className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-extrabold text-[var(--text-primary)] mt-1.5 tabular-nums">
            <AnimatedNumber value={analytics.avgBillValuePaise} format="inr" />
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Today&apos;s basket mean</p>
        </Card>
      </motion.div>

      {/* Quick Shortcut Pills */}
      <motion.div variants={staggerItemVariants} className="grid grid-cols-3 gap-2.5">
        <Button
          variant="outline"
          onClick={() => navigate('/cashier/khata')}
          leftIcon={<IndianRupee className="h-4 w-4 text-amber-500" />}
          className="justify-start"
        >
          Collect Khata
        </Button>
        <Button
          variant="outline"
          onClick={() => navigate('/cashier/cash-drawer')}
          leftIcon={<Vault className="h-4 w-4 text-emerald-500" />}
          className="justify-start"
        >
          Cash Drawer
        </Button>
        <Button
          variant="outline"
          onClick={() => navigate('/cashier/reports')}
          leftIcon={<ArrowUpRight className="h-4 w-4 text-indigo-500" />}
          className="justify-start"
        >
          Shift Summary
        </Button>
      </motion.div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <motion.div variants={staggerItemVariants} className="lg:col-span-2">
          <Card className="h-full">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Hourly Sales Trend
                </h2>
                <p className="text-xs text-[var(--text-muted)]">Live revenue curve across store hours</p>
              </div>
              <Badge tone="indigo">Today</Badge>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.hourlyBuckets}>
                  <defs>
                    <linearGradient id="hourlyRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="hourLabel" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" width={42} />
                  <Tooltip
                    formatter={(val) => [`₹${val}`, 'Revenue']}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid rgba(148,163,184,0.2)',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenueRupees"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    fill="url(#hourlyRevGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </motion.div>

        <motion.div variants={staggerItemVariants}>
          <Card className="h-full flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Payment Mode Mix</h2>
              <p className="text-xs text-[var(--text-muted)]">Cash, UPI, Card &amp; Khata split</p>
            </div>
            {analytics.paymentBreakdown.length > 0 ? (
              <>
                <div className="h-40 w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.paymentBreakdown}
                        dataKey="amountRupees"
                        nameKey="mode"
                        innerRadius={38}
                        outerRadius={64}
                        paddingAngle={3}
                        isAnimationActive={false}
                      >
                        {analytics.paymentBreakdown.map((entry, idx) => (
                          <Cell
                            key={entry.mode}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val) => `₹${val}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5">
                  {analytics.paymentBreakdown.map((pm, idx) => (
                    <div key={pm.mode} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        {pm.mode}
                      </span>
                      <span className="font-bold text-[var(--text-primary)] tabular-nums">
                        {formatINR(pm.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-[var(--text-muted)] py-12 text-center">
                No transactions recorded today yet.
              </p>
            )}
          </Card>
        </motion.div>
      </div>

      {/* Top Selling Products & Recent Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <motion.div variants={staggerItemVariants}>
          <Card>
            <h2 className="text-sm font-bold text-[var(--text-primary)] mb-3">
              Top Selling Products Today
            </h2>
            {analytics.topProducts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Complete bills to see top-selling products.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.topProducts.slice(0, 5).map((prod, idx) => (
                  <div
                    key={prod.productId}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-app)] p-3 border border-[var(--border-subtle)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-7 w-7 rounded-lg bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 text-xs font-bold flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {prod.productName}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                      {formatINR(prod.revenuePaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </motion.div>

        <motion.div variants={staggerItemVariants}>
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Recent Bills</h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/cashier/bills')}>
                View All
              </Button>
            </div>
            {recentBills.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No bills generated yet.
              </p>
            ) : (
              <div className="space-y-2">
                {recentBills.map((bill) => (
                  <div
                    key={bill.id}
                    onClick={() => navigate('/cashier/bills')}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-app)] p-3 border border-[var(--border-subtle)] hover:border-indigo-500/35 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        {bill.billNumber}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {bill.customerName ?? 'Walk-in Customer'} •{' '}
                        {new Date(bill.billDate).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {formatINR(bill.grandTotalPaise)}
                      </p>
                      <Badge tone="blue" className="text-[10px]">
                        {bill.paymentMode}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}
