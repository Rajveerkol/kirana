import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  todayDateStr,
  type KiranaDatabase,
} from '@/db/database';
import type {
  GoodsReceipt,
  PurchaseOrder,
  PurchaseOrderItem,
  Supplier,
  SupplierLedgerEntry,
} from '@/db/schema';
import { calculateGstBreakdown, rupeesToPaise, type Paise } from '@/domain/money';
import { fromBaseQuantity, getPriceMultiplierForBaseQty, toBaseQuantity, type ProductUnit } from '@/domain/units';
import { assertPermission, type AuthSessionUser } from './authService';

export interface CreateSupplierInput {
  name: string;
  phone: string;
  email?: string;
  address: string;
  gstin?: string;
  openingBalanceRupees: number;
  notes?: string;
}

export async function createSupplier(
  input: CreateSupplierInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Supplier> {
  assertPermission(actor, 'suppliers.manage', 'STOCK_MANAGER');
  const ts = nowIso();
  const openingPaise = rupeesToPaise(input.openingBalanceRupees);

  const supplier: Supplier = {
    id: newId(),
    name: input.name.trim(),
    phone: input.phone.trim(),
    email: input.email?.trim() || undefined,
    address: input.address.trim(),
    gstin: input.gstin?.trim().toUpperCase() || undefined,
    openingBalancePaise: openingPaise,
    outstandingBalancePaise: openingPaise,
    notes: input.notes?.trim() || undefined,
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction(
    'rw',
    [database.suppliers, database.supplier_ledger, database.audit_logs],
    async () => {
      await database.suppliers.add(supplier);
      if (openingPaise > 0) {
        await database.supplier_ledger.add({
          id: newId(),
          supplierId: supplier.id,
          entryType: 'OPENING_BALANCE',
          amountPaise: openingPaise,
          direction: 'CREDIT',
          balanceAfterPaise: openingPaise,
          notes: 'Opening supplier payable',
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });
      }
      await recordAuditLog(database, {
        action: 'SUPPLIER_CREATED',
        entityType: 'suppliers',
        entityId: supplier.id,
        summary: `Added supplier "${supplier.name}"`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return supplier;
}

export async function recordSupplierPayment(
  params: {
    supplierId: string;
    amountPaise: Paise;
    paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';
    referenceNumber?: string;
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<SupplierLedgerEntry> {
  assertPermission(actor, 'suppliers.manage', 'STOCK_MANAGER');
  const amount = Math.round(params.amountPaise);
  if (amount <= 0) throw new Error('Payment amount must be positive.');

  let entry!: SupplierLedgerEntry;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [database.suppliers, database.supplier_ledger, database.payments, database.audit_logs],
    async () => {
      const supplier = await database.suppliers.get(params.supplierId);
      if (!supplier) throw new Error('Supplier not found.');

      const nextBalance = supplier.outstandingBalancePaise - amount;
      await database.suppliers.update(supplier.id, {
        outstandingBalancePaise: nextBalance,
        updatedAt: ts,
      });

      entry = {
        id: newId(),
        supplierId: supplier.id,
        entryType: 'PAYMENT_MADE',
        amountPaise: amount,
        direction: 'DEBIT',
        balanceAfterPaise: nextBalance,
        paymentMode: params.paymentMode,
        referenceNumber: params.referenceNumber?.trim() || undefined,
        notes: params.notes?.trim() || `Paid via ${params.paymentMode}`,
        performedByUserId: actor.userId,
        performedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      };
      await database.supplier_ledger.add(entry);

      await database.payments.add({
        id: newId(),
        supplierId: supplier.id,
        paymentDirection: 'OUTFLOW',
        paymentMode: params.paymentMode === 'UPI' ? 'UPI' : 'CASH',
        amountPaise: amount,
        reference: params.referenceNumber || `SUP-${supplier.name}`,
        collectedByUserId: actor.userId,
        collectedByName: actor.displayName,
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      });

      await recordAuditLog(database, {
        action: 'SUPPLIER_PAYMENT_MADE',
        entityType: 'suppliers',
        entityId: supplier.id,
        summary: `Paid ₹${(amount / 100).toFixed(2)} (${params.paymentMode}) to ${supplier.name}`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return entry;
}

export interface CreatePurchaseOrderInput {
  supplierId: string;
  expectedDate?: string;
  notes?: string;
  items: Array<{
    productId: string;
    orderedDisplayQty: number;
    rateRupees: number;
    gstRatePercent: number;
  }>;
}

export async function createPurchaseOrder(
  input: CreatePurchaseOrderInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<{ po: PurchaseOrder; items: PurchaseOrderItem[] }> {
  assertPermission(actor, 'purchases.manage', 'STOCK_MANAGER');
  if (input.items.length === 0) throw new Error('Add at least one item to purchase order.');

  const supplier = await database.suppliers.get(input.supplierId);
  if (!supplier) throw new Error('Supplier not found.');

  const settings = await database.settings.where('key').equals('app_settings').first();
  const poPrefix = settings?.poPrefix ?? 'PO';
  const count = await database.purchase_orders.count();
  const poNumber = `${poPrefix}-${todayDateStr().replace(/-/g, '')}-${String(count + 1).padStart(3, '0')}`;
  const ts = nowIso();
  const poId = newId();

  let subtotalPaise = 0;
  let taxPaise = 0;
  let totalPaise = 0;
  const poItems: PurchaseOrderItem[] = [];

  for (const row of input.items) {
    const product = await database.products.get(row.productId);
    if (!product) throw new Error('Product in PO not found.');
    const orderedQtyBase = toBaseQuantity(row.orderedDisplayQty, product.unit);
    if (orderedQtyBase <= 0) throw new Error(`Invalid quantity for ${product.name}.`);

    const ratePaise = rupeesToPaise(row.rateRupees);
    const mult = getPriceMultiplierForBaseQty(orderedQtyBase, product.unit);
    const rawAmount = Math.round(ratePaise * mult);
    const gst = calculateGstBreakdown({
      amountPaise: rawAmount,
      gstRatePercent: row.gstRatePercent,
      isInclusive: false,
    });

    subtotalPaise += gst.taxablePaise;
    taxPaise += gst.gstAmountPaise;
    totalPaise += gst.totalPaise;

    poItems.push({
      id: newId(),
      purchaseOrderId: poId,
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      orderedQtyBase,
      receivedQtyBase: 0,
      ratePaise,
      gstRatePercent: row.gstRatePercent,
      lineTotalPaise: gst.totalPaise,
      createdAt: ts,
      updatedAt: ts,
    });
  }

  const po: PurchaseOrder = {
    id: poId,
    poNumber,
    supplierId: supplier.id,
    supplierName: supplier.name,
    status: 'ORDERED',
    orderDate: todayDateStr(),
    expectedDate: input.expectedDate,
    subtotalPaise,
    taxPaise,
    totalPaise,
    notes: input.notes?.trim(),
    createdByUserId: actor.userId,
    createdByName: actor.displayName,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction(
    'rw',
    [database.purchase_orders, database.purchase_order_items, database.audit_logs],
    async () => {
      await database.purchase_orders.add(po);
      await database.purchase_order_items.bulkAdd(poItems);
      await recordAuditLog(database, {
        action: 'PO_CREATED',
        entityType: 'purchase_orders',
        entityId: poId,
        summary: `Created Purchase Order ${poNumber} for ${supplier.name} (₹${(totalPaise / 100).toFixed(2)})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return { po, items: poItems };
}

export interface ReceiveGrnInput {
  supplierId: string;
  purchaseOrderId?: string;
  invoiceNumber?: string;
  paidAmountRupees?: number;
  notes?: string;
  items: Array<{
    productId: string;
    receivedDisplayQty: number;
    rateRupees: number;
    gstRatePercent: number;
    batchNumber?: string;
    expiryDate?: string;
  }>;
}

/**
 * Goods Received Note (GRN) atomic workflow:
 * - Verifies quantities & rates
 * - Updates product stock, purchase price, inventory, batches, and stock_movements
 * - Updates Purchase Order status (PARTIAL or RECEIVED) if linked
 * - Updates Supplier payable & supplier_ledger (plus optional immediate payment)
 */
export async function receiveGoodsNote(
  input: ReceiveGrnInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<GoodsReceipt> {
  assertPermission(actor, 'purchases.manage', 'STOCK_MANAGER');
  if (input.items.length === 0) throw new Error('Add at least one item to receive stock.');

  let grn!: GoodsReceipt;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [
      database.settings,
      database.suppliers,
      database.supplier_ledger,
      database.purchase_orders,
      database.purchase_order_items,
      database.goods_receipts,
      database.products,
      database.inventory,
      database.batches,
      database.stock_movements,
      database.audit_logs,
    ],
    async () => {
      const supplier = await database.suppliers.get(input.supplierId);
      if (!supplier) throw new Error('Supplier not found.');

      const settings = await database.settings.where('key').equals('app_settings').first();
      const grnPrefix = settings?.grnPrefix ?? 'GRN';
      const grnCount = await database.goods_receipts.count();
      const grnNumber = `${grnPrefix}-${todayDateStr().replace(/-/g, '')}-${String(grnCount + 1).padStart(3, '0')}`;
      const grnId = newId();

      const linkedPo = input.purchaseOrderId
        ? await database.purchase_orders.get(input.purchaseOrderId)
        : undefined;
      const poItems = linkedPo
        ? await database.purchase_order_items.where('purchaseOrderId').equals(linkedPo.id).toArray()
        : [];
      const poItemMap = new Map(poItems.map((i) => [i.productId, i]));

      let subtotalPaise = 0;
      let taxPaise = 0;
      let totalPaise = 0;
      const itemsSummary: GoodsReceipt['itemsSummary'] = [];

      for (const row of input.items) {
        const product = await database.products.get(row.productId);
        if (!product) throw new Error('Product not found.');
        const receivedBase = toBaseQuantity(row.receivedDisplayQty, product.unit);
        if (receivedBase <= 0) continue;

        const ratePaise = rupeesToPaise(row.rateRupees);
        const mult = getPriceMultiplierForBaseQty(receivedBase, product.unit);
        const rawAmount = Math.round(ratePaise * mult);
        const gst = calculateGstBreakdown({
          amountPaise: rawAmount,
          gstRatePercent: row.gstRatePercent,
          isInclusive: false,
        });

        subtotalPaise += gst.taxablePaise;
        taxPaise += gst.gstAmountPaise;
        totalPaise += gst.totalPaise;

        const nextStock = product.currentStockBase + receivedBase;
        await database.products.update(product.id, {
          currentStockBase: nextStock,
          purchasePricePaise: ratePaise,
          expiryDate: row.expiryDate || product.expiryDate,
          supplierId: supplier.id,
          updatedAt: ts,
        });

        const inv = await database.inventory.where('productId').equals(product.id).first();
        if (inv) {
          await database.inventory.update(inv.id, {
            totalStockBase: nextStock,
            availableStockBase: Math.max(0, nextStock - inv.reservedStockBase),
            averageCostPaise: ratePaise,
            lastRestockedAt: ts,
            updatedAt: ts,
          });
        }

        const batchId = newId();
        const batchNumber = row.batchNumber?.trim() || `B-${grnNumber.slice(-6)}`;
        await database.batches.add({
          id: batchId,
          productId: product.id,
          batchNumber,
          quantityBase: receivedBase,
          remainingBase: receivedBase,
          purchasePricePaise: ratePaise,
          expiryDate: row.expiryDate || undefined,
          receivedAt: ts,
          grnId,
          status: 'ACTIVE',
          createdAt: ts,
          updatedAt: ts,
        });

        await database.stock_movements.add({
          id: newId(),
          productId: product.id,
          productName: product.name,
          batchId,
          movementType: 'PURCHASE_GRN',
          deltaBase: receivedBase,
          balanceAfterBase: nextStock,
          unitCostPaise: ratePaise,
          referenceType: 'GRN',
          referenceId: grnId,
          referenceNumber: grnNumber,
          reason: `Received from ${supplier.name} (${grnNumber})`,
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });

        const matchedPoItem = poItemMap.get(product.id);
        if (matchedPoItem) {
          await database.purchase_order_items.update(matchedPoItem.id, {
            receivedQtyBase: matchedPoItem.receivedQtyBase + receivedBase,
            updatedAt: ts,
          });
        }

        itemsSummary.push({
          productId: product.id,
          productName: product.name,
          receivedQtyBase: receivedBase,
          ratePaise,
          batchNumber,
          expiryDate: row.expiryDate,
          lineTotalPaise: gst.totalPaise,
        });
      }

      if (itemsSummary.length === 0) {
        throw new Error('Enter positive received quantities for at least one product.');
      }

      if (linkedPo) {
        const updatedPoItems = await database.purchase_order_items
          .where('purchaseOrderId')
          .equals(linkedPo.id)
          .toArray();
        const allReceived = updatedPoItems.every((i) => i.receivedQtyBase >= i.orderedQtyBase);
        await database.purchase_orders.update(linkedPo.id, {
          status: allReceived ? 'RECEIVED' : 'PARTIAL',
          updatedAt: ts,
        });
      }

      const paidNowPaise = Math.min(totalPaise, rupeesToPaise(input.paidAmountRupees ?? 0));
      let nextSupplierBalance = supplier.outstandingBalancePaise + totalPaise;

      await database.supplier_ledger.add({
        id: newId(),
        supplierId: supplier.id,
        entryType: 'PURCHASE_GRN',
        amountPaise: totalPaise,
        direction: 'CREDIT',
        balanceAfterPaise: nextSupplierBalance,
        grnId,
        referenceNumber: input.invoiceNumber || grnNumber,
        notes: `Stock received via ${grnNumber}`,
        performedByUserId: actor.userId,
        performedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      });

      if (paidNowPaise > 0) {
        nextSupplierBalance -= paidNowPaise;
        await database.supplier_ledger.add({
          id: newId(),
          supplierId: supplier.id,
          entryType: 'PAYMENT_MADE',
          amountPaise: paidNowPaise,
          direction: 'DEBIT',
          balanceAfterPaise: nextSupplierBalance,
          paymentMode: 'CASH',
          grnId,
          referenceNumber: grnNumber,
          notes: `Immediate payment on ${grnNumber}`,
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });
      }

      await database.suppliers.update(supplier.id, {
        outstandingBalancePaise: nextSupplierBalance,
        updatedAt: ts,
      });

      grn = {
        id: grnId,
        grnNumber,
        purchaseOrderId: linkedPo?.id,
        poNumber: linkedPo?.poNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        invoiceNumber: input.invoiceNumber?.trim(),
        receivedDate: todayDateStr(),
        subtotalPaise,
        taxPaise,
        totalPaise,
        paidAmountPaise: paidNowPaise,
        notes: input.notes?.trim(),
        itemsSummary,
        receivedByUserId: actor.userId,
        receivedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      };

      await database.goods_receipts.add(grn);

      await recordAuditLog(database, {
        action: 'GRN_RECEIVED',
        entityType: 'goods_receipts',
        entityId: grnId,
        summary: `Received ${grnNumber} from ${supplier.name} for ₹${(totalPaise / 100).toFixed(2)}`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return grn;
}

export async function getSupplierRateComparison(
  database: KiranaDatabase = db,
): Promise<
  Array<{
    productId: string;
    productName: string;
    unit: ProductUnit;
    rates: Array<{
      supplierId: string;
      supplierName: string;
      lastRatePaise: number;
      lastReceivedDate: string;
      lastQtyDisplay: number;
    }>;
  }>
> {
  const [grns, products] = await Promise.all([
    database.goods_receipts.orderBy('createdAt').reverse().toArray(),
    database.products.toArray(),
  ]);
  const prodMap = new Map(products.map((p) => [p.id, p]));
  const compMap = new Map<
    string,
    Map<
      string,
      {
        supplierId: string;
        supplierName: string;
        lastRatePaise: number;
        lastReceivedDate: string;
        lastQtyDisplay: number;
      }
    >
  >();

  for (const grn of grns) {
    for (const item of grn.itemsSummary) {
      const prod = prodMap.get(item.productId);
      if (!prod) continue;
      if (!compMap.has(prod.id)) compMap.set(prod.id, new Map());
      const supMap = compMap.get(prod.id)!;
      if (!supMap.has(grn.supplierId)) {
        supMap.set(grn.supplierId, {
          supplierId: grn.supplierId,
          supplierName: grn.supplierName,
          lastRatePaise: item.ratePaise,
          lastReceivedDate: grn.receivedDate,
          lastQtyDisplay: fromBaseQuantity(item.receivedQtyBase, prod.unit),
        });
      }
    }
  }

  return Array.from(compMap.entries()).map(([productId, supMap]) => {
    const prod = prodMap.get(productId)!;
    return {
      productId,
      productName: prod.name,
      unit: prod.unit,
      rates: Array.from(supMap.values()).sort((a, b) => a.lastRatePaise - b.lastRatePaise),
    };
  });
}
