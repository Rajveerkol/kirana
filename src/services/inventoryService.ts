import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type { BatchRecord, Product, StockMovementType } from '@/db/schema';
import { assertPermission, type AuthSessionUser } from './authService';

export async function adjustProductStock(
  params: {
    productId: string;
    deltaBase: number;
    movementType: Exclude<StockMovementType, 'SALE' | 'RETURN' | 'PURCHASE_GRN' | 'OPENING'>;
    reason: string;
    batchId?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<number> {
  if (params.movementType === 'AUDIT_ADJUSTMENT') {
    assertPermission(actor, 'inventory.audit', 'STOCK_MANAGER');
  } else if (params.movementType === 'WASTAGE' || params.movementType === 'EXPIRY_WRITEOFF') {
    assertPermission(actor, 'inventory.wastage', 'STOCK_MANAGER');
  } else {
    assertPermission(actor, 'inventory.manage', 'STOCK_MANAGER');
  }

  let newBalance = 0;

  await database.transaction(
    'rw',
    [database.products, database.inventory, database.stock_movements, database.batches, database.audit_logs],
    async () => {
      const product = await database.products.get(params.productId);
      if (!product) throw new Error('Product not found.');

      const nextStock = Math.max(0, product.currentStockBase + Math.round(params.deltaBase));
      const actualDelta = nextStock - product.currentStockBase;
      const ts = nowIso();

      await database.products.update(product.id, {
        currentStockBase: nextStock,
        updatedAt: ts,
      });

      const inv = await database.inventory.where('productId').equals(product.id).first();
      if (inv) {
        await database.inventory.update(inv.id, {
          totalStockBase: nextStock,
          availableStockBase: Math.max(0, nextStock - inv.reservedStockBase),
          lastAuditedAt: params.movementType === 'AUDIT_ADJUSTMENT' ? ts : inv.lastAuditedAt,
          updatedAt: ts,
        });
      }

      if (params.batchId) {
        const batch = await database.batches.get(params.batchId);
        if (batch) {
          const nextRem = Math.max(0, batch.remainingBase + actualDelta);
          await database.batches.update(batch.id, {
            remainingBase: nextRem,
            status:
              params.movementType === 'EXPIRY_WRITEOFF'
                ? 'WRITTEN_OFF'
                : nextRem === 0
                  ? 'DEPLETED'
                  : 'ACTIVE',
            updatedAt: ts,
          });
        }
      }

      await database.stock_movements.add({
        id: newId(),
        productId: product.id,
        productName: product.name,
        batchId: params.batchId,
        movementType: params.movementType,
        deltaBase: actualDelta,
        balanceAfterBase: nextStock,
        unitCostPaise: product.purchasePricePaise,
        referenceType:
          params.movementType === 'AUDIT_ADJUSTMENT'
            ? 'AUDIT'
            : params.movementType === 'WASTAGE' || params.movementType === 'EXPIRY_WRITEOFF'
              ? 'WASTAGE'
              : 'MANUAL',
        reason: params.reason,
        performedByUserId: actor.userId,
        performedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      });

      await recordAuditLog(database, {
        action: `STOCK_${params.movementType}`,
        entityType: 'products',
        entityId: product.id,
        summary: `${params.movementType}: ${product.name} (${actualDelta >= 0 ? '+' : ''}${actualDelta} base units) — ${params.reason}`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });

      newBalance = nextStock;
    },
  );

  return newBalance;
}

export async function performStockAudit(
  items: Array<{ productId: string; physicalCountBase: number; notes?: string }>,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<{ adjustedCount: number }> {
  assertPermission(actor, 'inventory.audit', 'STOCK_MANAGER');

  let adjustedCount = 0;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [database.products, database.inventory, database.stock_movements, database.audit_logs],
    async () => {
      for (const item of items) {
        const product = await database.products.get(item.productId);
        if (!product) continue;

        const targetBase = Math.max(0, Math.round(item.physicalCountBase));
        const delta = targetBase - product.currentStockBase;

        const inv = await database.inventory.where('productId').equals(product.id).first();
        if (inv) {
          await database.inventory.update(inv.id, {
            totalStockBase: targetBase,
            availableStockBase: Math.max(0, targetBase - inv.reservedStockBase),
            lastAuditedAt: ts,
            updatedAt: ts,
          });
        }

        if (delta !== 0) {
          await database.products.update(product.id, {
            currentStockBase: targetBase,
            updatedAt: ts,
          });

          await database.stock_movements.add({
            id: newId(),
            productId: product.id,
            productName: product.name,
            movementType: 'AUDIT_ADJUSTMENT',
            deltaBase: delta,
            balanceAfterBase: targetBase,
            unitCostPaise: product.purchasePricePaise,
            referenceType: 'AUDIT',
            reason: item.notes?.trim() || 'Physical stock audit reconciliation',
            performedByUserId: actor.userId,
            performedByName: actor.displayName,
            createdAt: ts,
            updatedAt: ts,
          });
          adjustedCount += 1;
        }
      }

      await recordAuditLog(database, {
        action: 'STOCK_AUDIT_COMPLETED',
        entityType: 'inventory',
        summary: `Completed stock audit across ${items.length} products (${adjustedCount} variance adjustments)`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return { adjustedCount };
}

export function getExpiringProducts(
  products: Product[],
  batches: BatchRecord[],
  withinDays = 30,
): Array<{
  product: Product;
  expiryDate: string;
  daysLeft: number;
  batchNumber?: string;
  remainingBase: number;
}> {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const prodMap = new Map(products.map((p) => [p.id, p]));
  const results: Array<{
    product: Product;
    expiryDate: string;
    daysLeft: number;
    batchNumber?: string;
    remainingBase: number;
  }> = [];

  const activeBatches = batches.filter(
    (b) => b.status === 'ACTIVE' && b.remainingBase > 0 && Boolean(b.expiryDate),
  );

  const seenProductIds = new Set<string>();
  for (const batch of activeBatches) {
    const p = prodMap.get(batch.productId);
    if (!p || !p.isActive || !batch.expiryDate) continue;
    const exp = new Date(`${batch.expiryDate}T00:00:00`);
    const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
    if (daysLeft <= withinDays) {
      seenProductIds.add(p.id);
      results.push({
        product: p,
        expiryDate: batch.expiryDate,
        daysLeft,
        batchNumber: batch.batchNumber,
        remainingBase: batch.remainingBase,
      });
    }
  }

  // Also include products with product-level expiryDate not covered by active batches
  for (const p of products) {
    if (!p.isActive || !p.expiryDate || p.currentStockBase <= 0 || seenProductIds.has(p.id)) {
      continue;
    }
    const exp = new Date(`${p.expiryDate}T00:00:00`);
    const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / 86400000);
    if (daysLeft <= withinDays) {
      results.push({
        product: p,
        expiryDate: p.expiryDate,
        daysLeft,
        remainingBase: p.currentStockBase,
      });
    }
  }

  return results.sort((a, b) => a.daysLeft - b.daysLeft);
}
