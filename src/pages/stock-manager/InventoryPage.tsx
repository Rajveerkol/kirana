import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  History,
  Layers,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/database';
import type { Product } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import {
  adjustProductStock,
  getExpiringProducts,
  performStockAudit,
} from '@/services/inventoryService';
import { formatBaseQuantity, fromBaseQuantity, getUnitShortLabel, toBaseQuantity } from '@/domain/units';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Badge } from '@/design/components/Badge';
import { SegmentedTabs } from '@/design/components/Tabs';
import { BottomSheet } from '@/design/components/BottomSheet';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

type InvTab = 'levels' | 'low' | 'movements' | 'expiry' | 'wastage' | 'audit';

export function InventoryPage() {
  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as InvTab) || 'levels';
  const session = useAuthStore((s) => s.session);

  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const movements =
    useLiveQuery(() => db.stock_movements.orderBy('createdAt').reverse().limit(100).toArray(), []) ?? [];

  const [tab, setTab] = useState<InvTab>(initialTab);
  const [query, setQuery] = useState('');

  // Manual Adjustment / Wastage sheet
  const [adjProduct, setAdjProduct] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<'MANUAL_ADJUSTMENT' | 'WASTAGE'>('MANUAL_ADJUSTMENT');
  const [adjQtyDisplay, setAdjQtyDisplay] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Physical Audit map (productId -> display string)
  const [auditMap, setAuditMap] = useState<Record<string, string>>({});
  const [auditSaving, setAuditSaving] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);
  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lowStockProducts = useMemo(
    () => activeProducts.filter((p) => p.currentStockBase <= p.minStockBase),
    [activeProducts],
  );
  const expiringList = useMemo(() => getExpiringProducts(products, batches, 45), [products, batches]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeProducts.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [activeProducts, query]);

  const handleStockAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !adjProduct) return;
    try {
      const parsed = Number.parseFloat(adjQtyDisplay || '0');
      const absBase = toBaseQuantity(Math.abs(parsed), adjProduct.unit);
      const deltaBase = adjType === 'WASTAGE' ? -absBase : parsed < 0 ? -absBase : absBase;

      await adjustProductStock(
        {
          productId: adjProduct.id,
          deltaBase,
          movementType: adjType,
          reason: adjReason || (adjType === 'WASTAGE' ? 'Spoilage / Damaged' : 'Manual adjustment'),
        },
        session,
      );
      setAdjProduct(null);
      setAdjQtyDisplay('');
      setAdjReason('');
      toast.success('Stock Updated');
    } catch (err) {
      toast.error('Adjustment failed', (err as Error).message);
    }
  };

  const handleSaveAudit = async () => {
    if (!session) return;
    const entries = Object.entries(auditMap)
      .filter(([, val]) => val !== '')
      .map(([productId, val]) => {
        const prod = prodMap.get(productId);
        return {
          productId,
          physicalCountBase: prod
            ? toBaseQuantity(Number.parseFloat(val || '0'), prod.unit)
            : 0,
        };
      });

    if (entries.length === 0) {
      toast.info('Enter counted quantities first');
      return;
    }

    setAuditSaving(true);
    try {
      const res = await performStockAudit(entries, session);
      setAuditMap({});
      toast.success('Stock Audit Saved', `${res.adjustedCount} variance adjustments recorded.`);
    } catch (err) {
      toast.error('Audit failed', (err as Error).message);
    } finally {
      setAuditSaving(false);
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
        <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Inventory Operations</h1>
        <SegmentedTabs
          layoutId="inventory-tabs"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'levels', label: 'Levels', icon: <Layers className="h-3.5 w-3.5" /> },
            {
              id: 'low',
              label: 'Alerts',
              badge: lowStockProducts.length,
              icon: <AlertTriangle className="h-3.5 w-3.5" />,
            },
            { id: 'movements', label: 'Movements', icon: <History className="h-3.5 w-3.5" /> },
            {
              id: 'expiry',
              label: 'Expiry',
              badge: expiringList.length,
              icon: <CalendarClock className="h-3.5 w-3.5" />,
            },
            { id: 'wastage', label: 'Wastage', icon: <Trash2 className="h-3.5 w-3.5" /> },
            { id: 'audit', label: 'Audit', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
          ]}
        />
      </motion.div>

      {(tab === 'levels' || tab === 'audit' || tab === 'wastage') && (
        <Input
          placeholder="Filter inventory by product or SKU..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {tab === 'levels' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredProducts.map((p) => {
            const pct =
              p.maxStockBase > 0
                ? Math.min(100, Math.round((p.currentStockBase / p.maxStockBase) * 100))
                : 50;
            const isLow = p.currentStockBase <= p.minStockBase;
            return (
              <Card key={p.id} className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">{p.name}</h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {p.sku} • Min {formatBaseQuantity(p.minStockBase, p.unit)}
                    </p>
                  </div>
                  <Badge tone={p.currentStockBase <= 0 ? 'danger' : isLow ? 'warning' : 'success'}>
                    {formatBaseQuantity(p.currentStockBase, p.unit)}
                  </Badge>
                </div>

                <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      p.currentStockBase <= 0
                        ? 'bg-red-500'
                        : isLow
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAdjProduct(p);
                      setAdjType('MANUAL_ADJUSTMENT');
                      setAdjQtyDisplay('');
                      setAdjReason('');
                    }}
                  >
                    Adjust (+/-)
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'low' && (
        <div className="space-y-2.5">
          {lowStockProducts.length === 0 ? (
            <Card className="text-center py-8 text-sm text-[var(--text-muted)]">
              All products are above minimum stock levels!
            </Card>
          ) : (
            lowStockProducts.map((p) => (
              <Card key={p.id} className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text-primary)]">{p.name}</span>
                    <Badge tone={p.currentStockBase <= 0 ? 'danger' : 'warning'} pulse>
                      {p.currentStockBase <= 0 ? 'Out of Stock' : 'Low Stock'}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Current: {formatBaseQuantity(p.currentStockBase, p.unit)} / Min:{' '}
                    {formatBaseQuantity(p.minStockBase, p.unit)}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setAdjProduct(p);
                    setAdjType('MANUAL_ADJUSTMENT');
                  }}
                >
                  Restock
                </Button>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'movements' && (
        <div className="space-y-2">
          {movements.map((m) => {
            const p = prodMap.get(m.productId);
            const isIn = m.deltaBase >= 0;
            return (
              <Card key={m.id} padding="sm" className="flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[var(--text-primary)] truncate">{m.productName}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {m.movementType} • {new Date(m.createdAt).toLocaleString('en-IN')} • {m.reason}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className={`font-extrabold ${isIn ? 'text-emerald-600' : 'text-red-500'}`}>
                    {isIn ? '+' : ''}
                    {p ? formatBaseQuantity(m.deltaBase, p.unit) : m.deltaBase}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Bal: {p ? formatBaseQuantity(m.balanceAfterBase, p.unit) : m.balanceAfterBase}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'expiry' && (
        <div className="space-y-2.5">
          {expiringList.length === 0 ? (
            <Card className="text-center py-8 text-sm text-[var(--text-muted)]">
              No expired or near-expiry items within 45 days.
            </Card>
          ) : (
            expiringList.map((e, idx) => (
              <Card key={`${e.product.id}-${idx}`} className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{e.product.name}</span>
                    <Badge tone={e.daysLeft <= 0 ? 'danger' : 'warning'}>
                      {e.daysLeft <= 0 ? 'EXPIRED' : `${e.daysLeft} days left`}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Exp: {e.expiryDate} {e.batchNumber ? `• Batch ${e.batchNumber}` : ''} • Remaining{' '}
                    {formatBaseQuantity(e.remainingBase, e.product.unit)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    session &&
                    void adjustProductStock(
                      {
                        productId: e.product.id,
                        deltaBase: -e.remainingBase,
                        movementType: 'EXPIRY_WRITEOFF',
                        reason: `Expiry write-off (${e.expiryDate})`,
                      },
                      session,
                    ).then(() => toast.success('Expiry Written Off'))
                  }
                >
                  Write Off
                </Button>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'wastage' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredProducts.map((p) => (
            <Card key={p.id} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{p.name}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Available: {formatBaseQuantity(p.currentStockBase, p.unit)}
                </p>
              </div>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setAdjProduct(p);
                  setAdjType('WASTAGE');
                  setAdjQtyDisplay('');
                  setAdjReason('');
                }}
              >
                Log Wastage
              </Button>
            </Card>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--text-muted)]">
              Enter physical shelf count to reconcile variance
            </p>
            <Button loading={auditSaving} onClick={() => void handleSaveAudit()}>
              Submit Stock Audit
            </Button>
          </div>
          <div className="space-y-2">
            {filteredProducts.map((p) => {
              const systemDisplay = fromBaseQuantity(p.currentStockBase, p.unit);
              const val = auditMap[p.id] ?? '';
              const variance =
                val !== '' ? Number.parseFloat(val) - systemDisplay : null;
              return (
                <Card key={p.id} padding="sm" className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{p.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      System: {systemDisplay} {getUnitShortLabel(p.unit)}
                      {variance !== null && variance !== 0 && (
                        <span
                          className={`ml-2 font-bold ${
                            variance > 0 ? 'text-emerald-600' : 'text-red-500'
                          }`}
                        >
                          ({variance > 0 ? '+' : ''}
                          {variance.toFixed(2)})
                        </span>
                      )}
                    </p>
                  </div>
                  <input
                    type="number"
                    step="any"
                    placeholder={String(systemDisplay)}
                    value={val}
                    onChange={(e) =>
                      setAuditMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                    }
                    className="w-28 min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-right text-sm font-bold tabular-nums"
                  />
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Stock Adjustment / Wastage BottomSheet */}
      <BottomSheet
        open={Boolean(adjProduct)}
        onClose={() => setAdjProduct(null)}
        title={adjType === 'WASTAGE' ? 'Record Wastage / Spoilage' : 'Adjust Stock'}
        subtitle={
          adjProduct
            ? `${adjProduct.name} • Current: ${formatBaseQuantity(
                adjProduct.currentStockBase,
                adjProduct.unit,
              )}`
            : ''
        }
      >
        {adjProduct && (
          <form onSubmit={handleStockAdjustmentSubmit} className="space-y-3.5">
            <Input
              label={`${adjType === 'WASTAGE' ? 'Wasted' : 'Delta (+/-)'} Quantity (${getUnitShortLabel(
                adjProduct.unit,
              )}) *`}
              type="number"
              step="any"
              placeholder={adjType === 'WASTAGE' ? 'e.g. 2' : 'e.g. 10 or -3'}
              value={adjQtyDisplay}
              onChange={(e) => setAdjQtyDisplay(e.target.value)}
              required
            />
            <Input
              label="Reason *"
              placeholder={
                adjType === 'WASTAGE' ? 'Damaged / Spillage / Spoiled' : 'Stock count correction'
              }
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              required
            />
            <Button
              type="submit"
              variant={adjType === 'WASTAGE' ? 'danger' : 'primary'}
              size="lg"
              className="w-full"
            >
              Confirm Update
            </Button>
          </form>
        )}
      </BottomSheet>
    </motion.div>
  );
}
