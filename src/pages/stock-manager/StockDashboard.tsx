import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  IndianRupee,
  Package,
  PackageX,
  Plus,
  Truck,
} from 'lucide-react';
import { db } from '@/db/database';
import { computeInventoryValuation, sumSupplierDues } from '@/services/analyticsService';
import { getExpiringProducts } from '@/services/inventoryService';
import { formatINR } from '@/domain/money';
import { formatBaseQuantity } from '@/domain/units';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Badge } from '@/design/components/Badge';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function StockDashboard() {
  const navigate = useNavigate();

  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const pos = useLiveQuery(() => db.purchase_orders.toArray(), []) ?? [];
  const grns = useLiveQuery(() => db.goods_receipts.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const movements =
    useLiveQuery(() => db.stock_movements.orderBy('createdAt').reverse().limit(8).toArray(), []) ?? [];

  const valuation = useMemo(() => computeInventoryValuation(products), [products]);
  const expiring = useMemo(() => getExpiringProducts(products, batches, 30), [products, batches]);
  const totalSupplierDuesPaise = useMemo(() => sumSupplierDues(suppliers), [suppliers]);

  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const openPoCount = pos.filter((p) => p.status === 'ORDERED' || p.status === 'PARTIAL').length;

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      {/* Hero Stock Value Banner */}
      <motion.div
        variants={staggerItemVariants}
        className="rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-900 to-teal-800 text-white p-5 sm:p-6 shadow-[var(--shadow-elevated)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">
            Inventory Asset Valuation (Cost Basis)
          </span>
          <div className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
            <AnimatedNumber value={valuation.totalCostValuationPaise} format="inr" />
          </div>
          <p className="text-xs sm:text-sm text-emerald-100/80">
            Retail Value:{' '}
            <span className="font-bold text-white">
              {formatINR(valuation.totalRetailValuationPaise)}
            </span>{' '}
            • {valuation.activeCount} active SKUs
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex gap-2.5">
          <Button
            onClick={() => navigate('/stock-manager/products')}
            leftIcon={<Plus className="h-4 w-4" />}
            className="bg-white text-slate-900 hover:bg-emerald-50 border-0 shadow-none"
          >
            Add Product
          </Button>
          <Button
            variant="secondary"
            onClick={() => navigate('/stock-manager/purchases')}
            leftIcon={<Truck className="h-4 w-4" />}
            className="bg-white/15 text-white hover:bg-white/25 border-white/20"
          >
            Receive Stock
          </Button>
        </div>
      </motion.div>

      {/* Primary Stock Manager Widgets */}
      <motion.div
        variants={staggerItemVariants}
        className="grid grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <Card interactive onClick={() => navigate('/stock-manager/products')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Total Products</span>
            <Package className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-extrabold mt-1.5 tabular-nums">
            <AnimatedNumber value={valuation.activeCount} />
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/stock-manager/inventory?tab=low')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Low Stock</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-amber-600 mt-1.5 tabular-nums">
            <AnimatedNumber value={valuation.lowStockCount} />
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/stock-manager/inventory?tab=low')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Out of Stock</span>
            <PackageX className="h-4 w-4 text-red-500" />
          </div>
          <p className="text-2xl font-extrabold text-red-600 mt-1.5 tabular-nums">
            <AnimatedNumber value={valuation.outOfStockCount} />
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/stock-manager/inventory?tab=expiry')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Expiring (30d)</span>
            <CalendarClock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-amber-600 mt-1.5 tabular-nums">
            <AnimatedNumber value={expiring.length} />
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/stock-manager/purchases')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Open POs</span>
            <Boxes className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-2xl font-extrabold text-blue-600 mt-1.5 tabular-nums">
            <AnimatedNumber value={openPoCount} />
          </p>
        </Card>

        <Card interactive onClick={() => navigate('/stock-manager/purchases')}>
          <div className="flex items-center justify-between text-[var(--text-muted)]">
            <span className="text-xs font-semibold">Supplier Dues</span>
            <IndianRupee className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-[var(--text-primary)] mt-1.5 tabular-nums">
            <AnimatedNumber value={totalSupplierDuesPaise} format="inr" compact />
          </p>
        </Card>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Stock Movements */}
        <motion.div variants={staggerItemVariants}>
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Recent Stock Movements
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/stock-manager/inventory?tab=movements')}
              >
                View Ledger
              </Button>
            </div>
            {movements.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No stock movements recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {movements.map((m) => {
                  const p = prodMap.get(m.productId);
                  const isIn = m.deltaBase >= 0;
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isIn
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-red-500/12 text-red-600'
                          }`}
                        >
                          {isIn ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--text-primary)] truncate">
                            {m.productName}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {m.movementType.replace(/_/g, ' ')} • {m.reason}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-extrabold tabular-nums shrink-0 ${
                          isIn ? 'text-emerald-600' : 'text-red-500'
                        }`}
                      >
                        {isIn ? '+' : ''}
                        {p ? formatBaseQuantity(m.deltaBase, p.unit) : m.deltaBase}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Expiring & Purchase Overview */}
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Expiry Watchlist (Next 30 Days)
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/stock-manager/inventory?tab=expiry')}
              >
                Manage
              </Button>
            </div>
            {expiring.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                No batches expiring within 30 days.
              </p>
            ) : (
              <div className="space-y-2">
                {expiring.slice(0, 4).map((e, i) => (
                  <div
                    key={`${e.product.id}-${i}`}
                    className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text-primary)] truncate">
                        {e.product.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Exp: {e.expiryDate} • Qty {formatBaseQuantity(e.remainingBase, e.product.unit)}
                      </p>
                    </div>
                    <Badge tone={e.daysLeft <= 0 ? 'danger' : e.daysLeft <= 7 ? 'warning' : 'neutral'}>
                      {e.daysLeft <= 0 ? 'EXPIRED' : `${e.daysLeft}d left`}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Purchase Overview</h2>
              <Badge tone="indigo">{grns.length} GRNs</Badge>
            </div>
            {grns.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3 text-center">
                No goods receipts recorded yet.
              </p>
            ) : (
              grns.slice(0, 3).map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold">{g.grnNumber}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {g.supplierName} • {g.receivedDate}
                    </p>
                  </div>
                  <span className="font-extrabold tabular-nums">{formatINR(g.totalPaise)}</span>
                </div>
              ))
            )}
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}
