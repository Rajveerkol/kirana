import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type {
  Bill,
  BillItem,
  HeldBill,
  PaymentMode,
  Product,
  ReturnItem,
  ReturnRecord,
} from '@/db/schema';
import {
  calculateGstBreakdown,
  computeLineItemTotals,
  type Paise,
} from '@/domain/money';
import { getPriceMultiplierForBaseQty } from '@/domain/units';
import { assertPermission, type AuthSessionUser } from './authService';

export interface CartLineInput {
  productId: string;
  quantityBase: number;
  discountType: 'flat' | 'percent';
  discountValue: number;
}

export interface PaymentAllocationInput {
  cashPaise: Paise;
  upiPaise: Paise;
  cardPaise: Paise;
  khataPaise: Paise;
  cashTenderedPaise?: Paise;
  upiReference?: string;
}

export interface CompleteBillInput {
  items: CartLineInput[];
  customerId?: string;
  billDiscountType: 'flat' | 'percent';
  billDiscountValue: number;
  redeemLoyaltyPoints?: number;
  isInterState?: boolean;
  paymentMode: PaymentMode;
  payment: PaymentAllocationInput;
  heldBillIdToDelete?: string;
  notes?: string;
  clientBillKey?: string; // Duplicate submission prevention key
}

export interface ComputedCartSummary {
  subtotalPaise: Paise;
  itemDiscountPaise: Paise;
  billDiscountPaise: Paise;
  loyaltyDiscountPaise: Paise;
  totalDiscountPaise: Paise;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalTaxPaise: Paise;
  grandTotalPaise: Paise;
  computedLines: Array<{
    product: Product;
    quantityBase: number;
    grossPaise: Paise;
    itemDiscountPaise: Paise;
    allocatedBillDiscountPaise: Paise;
    taxablePaise: Paise;
    cgstPaise: Paise;
    sgstPaise: Paise;
    igstPaise: Paise;
    lineTotalPaise: Paise;
  }>;
}

/**
 * Pure calculation helper for cart pricing, discounts, loyalty, and GST.
 */
export function computeCartSummary(params: {
  items: CartLineInput[];
  productById: Map<string, Product>;
  billDiscountType: 'flat' | 'percent';
  billDiscountValue: number;
  loyaltyDiscountPaise?: Paise;
  isInterState?: boolean;
}): ComputedCartSummary {
  let subtotalPaise = 0;
  let itemDiscountPaise = 0;

  const prelim = params.items.map((item) => {
    const product = params.productById.get(item.productId);
    if (!product) {
      throw new Error(`Product ${item.productId} not found in catalog.`);
    }
    if (item.quantityBase <= 0) {
      throw new Error(`Quantity for "${product.name}" must be greater than zero.`);
    }

    const multiplier = getPriceMultiplierForBaseQty(item.quantityBase, product.unit);
    const lineComp = computeLineItemTotals({
      unitPricePaise: product.sellingPricePaise,
      quantityMultiplier: multiplier,
      discountType: item.discountType,
      discountValue: item.discountValue,
      gstRatePercent: product.gstRatePercent,
      gstInclusive: product.gstInclusive,
      isInterState: params.isInterState,
    });

    subtotalPaise += lineComp.grossPaise;
    itemDiscountPaise += lineComp.discountPaise;

    return {
      product,
      quantityBase: Math.round(item.quantityBase),
      grossPaise: lineComp.grossPaise,
      itemDiscountPaise: lineComp.discountPaise,
      netAfterItemDiscount: lineComp.netBeforeBillDiscountPaise,
    };
  });

  const netSumBeforeBillDiscount = prelim.reduce((acc, l) => acc + l.netAfterItemDiscount, 0);

  let billDiscountPaise = 0;
  if (params.billDiscountType === 'percent') {
    const pct = Math.min(100, Math.max(0, params.billDiscountValue));
    billDiscountPaise = Math.round((netSumBeforeBillDiscount * pct) / 100);
  } else {
    billDiscountPaise = Math.min(
      netSumBeforeBillDiscount,
      Math.max(0, Math.round(params.billDiscountValue)),
    );
  }

  const loyaltyDiscountPaise = Math.min(
    Math.max(0, netSumBeforeBillDiscount - billDiscountPaise),
    Math.max(0, Math.round(params.loyaltyDiscountPaise ?? 0)),
  );

  const combinedExtraDiscount = billDiscountPaise + loyaltyDiscountPaise;

  let taxablePaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let grandTotalPaise = 0;
  let remainingExtraDiscount = combinedExtraDiscount;

  const computedLines = prelim.map((line, index) => {
    let allocatedBillDiscountPaise = 0;
    if (combinedExtraDiscount > 0 && netSumBeforeBillDiscount > 0) {
      if (index === prelim.length - 1) {
        allocatedBillDiscountPaise = Math.min(line.netAfterItemDiscount, remainingExtraDiscount);
      } else {
        allocatedBillDiscountPaise = Math.min(
          line.netAfterItemDiscount,
          Math.round((combinedExtraDiscount * line.netAfterItemDiscount) / netSumBeforeBillDiscount),
        );
        remainingExtraDiscount -= allocatedBillDiscountPaise;
      }
    }

    const netLineAmount = Math.max(0, line.netAfterItemDiscount - allocatedBillDiscountPaise);
    const gst = calculateGstBreakdown({
      amountPaise: netLineAmount,
      gstRatePercent: line.product.gstRatePercent,
      isInclusive: line.product.gstInclusive,
      isInterState: params.isInterState,
    });

    taxablePaise += gst.taxablePaise;
    cgstPaise += gst.cgstPaise;
    sgstPaise += gst.sgstPaise;
    igstPaise += gst.igstPaise;
    grandTotalPaise += gst.totalPaise;

    return {
      product: line.product,
      quantityBase: line.quantityBase,
      grossPaise: line.grossPaise,
      itemDiscountPaise: line.itemDiscountPaise,
      allocatedBillDiscountPaise,
      taxablePaise: gst.taxablePaise,
      cgstPaise: gst.cgstPaise,
      sgstPaise: gst.sgstPaise,
      igstPaise: gst.igstPaise,
      lineTotalPaise: gst.totalPaise,
    };
  });

  return {
    subtotalPaise,
    itemDiscountPaise,
    billDiscountPaise,
    loyaltyDiscountPaise,
    totalDiscountPaise: itemDiscountPaise + billDiscountPaise + loyaltyDiscountPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalTaxPaise: cgstPaise + sgstPaise + igstPaise,
    grandTotalPaise,
    computedLines,
  };
}

function generateSequentialBillNumber(prefix: string, existingCount: number): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  const rand = Math.floor(10 + Math.random() * 89);
  return `${prefix}-${y}${m}${d}-${seq}-${rand}`;
}

/**
 * Atomically complete a POS sale:
 * - Validates permissions, stock availability, payment allocations, and customer credit limit
 * - Creates bill + bill_items + payments
 * - Deducts inventory & batches (FIFO by expiry) + records stock_movements
 * - Updates customer Udhaar Khata & loyalty points if applicable
 * - Deletes held bill if resumed
 * - Appends audit_logs
 */
export async function completeBill(
  input: CompleteBillInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<{ bill: Bill; items: BillItem[] }> {
  assertPermission(actor, 'pos.billing');

  if (input.items.length === 0) {
    throw new Error('Cannot complete an empty bill.');
  }

  if (input.billDiscountValue > 0 || input.items.some((i) => i.discountValue > 0)) {
    assertPermission(actor, 'pos.discount');
  }

  let createdBill!: Bill;
  let createdItems: BillItem[] = [];

  await database.transaction(
    'rw',
    [
      database.settings,
      database.products,
      database.inventory,
      database.batches,
      database.stock_movements,
      database.customers,
      database.customer_ledger,
      database.bills,
      database.bill_items,
      database.payments,
      database.held_bills,
      database.loyalty_transactions,
      database.audit_logs,
      database.notifications,
    ],
    async () => {
      // Duplicate submission guard
      if (input.clientBillKey) {
        const dup = await database.bills
          .filter((b) => b.notes?.includes(`[ref:${input.clientBillKey}]`) ?? false)
          .first();
        if (dup) {
          throw new Error(`Duplicate bill prevented (already saved as ${dup.billNumber}).`);
        }
      }

      const settings = await database.settings.where('key').equals('app_settings').first();
      const allowNegativeStock = settings?.allowNegativeStock ?? false;
      const enableLoyalty = settings?.enableLoyalty ?? true;
      const pointValuePaise = settings?.loyaltyPointValuePaise ?? 50;
      const pointsPer100Rs = settings?.loyaltyPointsPer100Rs ?? 2;
      const billPrefix = settings?.billPrefix ?? 'KOS';

      const productList = await database.products.bulkGet(input.items.map((i) => i.productId));
      const productMap = new Map<string, Product>();
      for (const p of productList) {
        if (p) productMap.set(p.id, p);
      }

      // Check stock availability unless negative stock is permitted
      for (const item of input.items) {
        const prod = productMap.get(item.productId);
        if (!prod) throw new Error('One or more selected products no longer exist.');
        if (!allowNegativeStock && prod.currentStockBase < item.quantityBase) {
          throw new Error(
            `Insufficient stock for "${prod.name}". Available: ${prod.currentStockBase} base units.`,
          );
        }
      }

      let customer = input.customerId ? await database.customers.get(input.customerId) : undefined;
      if (input.customerId && !customer) {
        throw new Error('Selected customer record not found.');
      }

      const redeemPts = Math.max(0, Math.floor(input.redeemLoyaltyPoints ?? 0));
      if (redeemPts > 0) {
        if (!customer) throw new Error('Select a customer to redeem loyalty points.');
        if (customer.loyaltyPoints < redeemPts) {
          throw new Error(`Customer only has ${customer.loyaltyPoints} loyalty points.`);
        }
      }

      const loyaltyDiscountPaise = redeemPts * pointValuePaise;

      const summary = computeCartSummary({
        items: input.items,
        productById: productMap,
        billDiscountType: input.billDiscountType,
        billDiscountValue: input.billDiscountValue,
        loyaltyDiscountPaise,
        isInterState: input.isInterState ?? settings?.isInterStateDefault ?? false,
      });

      const cashPaise = Math.max(0, Math.round(input.payment.cashPaise));
      const upiPaise = Math.max(0, Math.round(input.payment.upiPaise));
      const cardPaise = Math.max(0, Math.round(input.payment.cardPaise));
      const khataPaise = Math.max(0, Math.round(input.payment.khataPaise));
      const allocatedTotal = cashPaise + upiPaise + cardPaise + khataPaise;

      if (allocatedTotal !== summary.grandTotalPaise) {
        throw new Error(
          `Payment total (${allocatedTotal} paise) must match Grand Total (${summary.grandTotalPaise} paise).`,
        );
      }

      if (khataPaise > 0) {
        assertPermission(actor, 'khata.credit_sale');
        if (!customer) {
          throw new Error('Customer must be selected for Khata credit billing.');
        }
        const projectedBalance = customer.currentBalancePaise + khataPaise;
        if (customer.creditLimitPaise > 0 && projectedBalance > customer.creditLimitPaise) {
          throw new Error(
            `Credit limit exceeded for ${customer.name}. Limit: ₹${(
              customer.creditLimitPaise / 100
            ).toFixed(2)}, Projected: ₹${(projectedBalance / 100).toFixed(2)}.`,
          );
        }
      }

      const cashTenderedPaise =
        cashPaise > 0 ? Math.max(cashPaise, Math.round(input.payment.cashTenderedPaise ?? cashPaise)) : 0;
      const changeReturnedPaise = Math.max(0, cashTenderedPaise - cashPaise);

      const billCount = await database.bills.count();
      const billNumber = generateSequentialBillNumber(billPrefix, billCount);
      const ts = nowIso();
      const billId = newId();

      const earnedPoints =
        customer && enableLoyalty
          ? Math.floor((summary.grandTotalPaise / 10000) * pointsPer100Rs)
          : 0;

      createdBill = {
        id: billId,
        billNumber,
        billDate: ts,
        customerId: customer?.id,
        customerName: customer?.name,
        customerPhone: customer?.phone,
        cashierUserId: actor.userId,
        cashierName: actor.displayName,
        itemCount: summary.computedLines.length,
        subtotalPaise: summary.subtotalPaise,
        itemDiscountPaise: summary.itemDiscountPaise,
        billDiscountPaise: summary.billDiscountPaise,
        totalDiscountPaise: summary.totalDiscountPaise,
        taxablePaise: summary.taxablePaise,
        cgstPaise: summary.cgstPaise,
        sgstPaise: summary.sgstPaise,
        igstPaise: summary.igstPaise,
        totalTaxPaise: summary.totalTaxPaise,
        grandTotalPaise: summary.grandTotalPaise,
        paymentMode: input.paymentMode,
        paidCashPaise: cashPaise,
        paidUpiPaise: upiPaise,
        paidCardPaise: cardPaise,
        paidKhataPaise: khataPaise,
        cashTenderedPaise,
        changeReturnedPaise,
        loyaltyPointsEarned: earnedPoints,
        loyaltyPointsRedeemed: redeemPts,
        loyaltyDiscountPaise: summary.loyaltyDiscountPaise,
        status: 'COMPLETED',
        notes: [input.notes?.trim(), input.clientBillKey ? `[ref:${input.clientBillKey}]` : '']
          .filter(Boolean)
          .join(' '),
        createdAt: ts,
        updatedAt: ts,
      };

      createdItems = summary.computedLines.map((line) => ({
        id: newId(),
        billId,
        productId: line.product.id,
        productName: line.product.name,
        sku: line.product.sku,
        barcode: line.product.barcode,
        hsnCode: line.product.hsnCode,
        unit: line.product.unit,
        quantityBase: line.quantityBase,
        returnedQtyBase: 0,
        unitSellingPricePaise: line.product.sellingPricePaise,
        unitPurchasePricePaise: line.product.purchasePricePaise,
        discountPaise: line.itemDiscountPaise + line.allocatedBillDiscountPaise,
        gstRatePercent: line.product.gstRatePercent,
        gstInclusive: line.product.gstInclusive,
        taxablePaise: line.taxablePaise,
        cgstPaise: line.cgstPaise,
        sgstPaise: line.sgstPaise,
        igstPaise: line.igstPaise,
        lineTotalPaise: line.lineTotalPaise,
        createdAt: ts,
        updatedAt: ts,
      }));

      await database.bills.add(createdBill);
      await database.bill_items.bulkAdd(createdItems);

      // Record payment records
      const paymentModesToRecord: Array<{ mode: 'CASH' | 'UPI' | 'CARD' | 'KHATA'; amount: Paise }> = [
        { mode: 'CASH', amount: cashPaise },
        { mode: 'UPI', amount: upiPaise },
        { mode: 'CARD', amount: cardPaise },
        { mode: 'KHATA', amount: khataPaise },
      ];

      for (const pm of paymentModesToRecord) {
        if (pm.amount > 0) {
          await database.payments.add({
            id: newId(),
            billId,
            billNumber,
            customerId: customer?.id,
            paymentDirection: 'INFLOW',
            paymentMode: pm.mode,
            amountPaise: pm.amount,
            reference: pm.mode === 'UPI' ? input.payment.upiReference : undefined,
            collectedByUserId: actor.userId,
            collectedByName: actor.displayName,
            paidAt: ts,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      // Deduct inventory & record stock movements + low stock notifications
      for (const line of summary.computedLines) {
        const freshProd = (await database.products.get(line.product.id))!;
        const nextStock = allowNegativeStock
          ? freshProd.currentStockBase - line.quantityBase
          : Math.max(0, freshProd.currentStockBase - line.quantityBase);

        await database.products.update(freshProd.id, {
          currentStockBase: nextStock,
          updatedAt: ts,
        });

        const inv = await database.inventory.where('productId').equals(freshProd.id).first();
        if (inv) {
          await database.inventory.update(inv.id, {
            totalStockBase: nextStock,
            availableStockBase: Math.max(0, nextStock - inv.reservedStockBase),
            updatedAt: ts,
          });
        }

        // Deduct from active batches FIFO
        let toDeduct = line.quantityBase;
        const activeBatches = (
          await database.batches
            .where('productId')
            .equals(freshProd.id)
            .and((b) => b.status === 'ACTIVE' && b.remainingBase > 0)
            .toArray()
        ).sort((a, b) => (a.expiryDate ?? '9999-12-31').localeCompare(b.expiryDate ?? '9999-12-31'));

        for (const batch of activeBatches) {
          if (toDeduct <= 0) break;
          const take = Math.min(batch.remainingBase, toDeduct);
          const rem = batch.remainingBase - take;
          await database.batches.update(batch.id, {
            remainingBase: rem,
            status: rem === 0 ? 'DEPLETED' : 'ACTIVE',
            updatedAt: ts,
          });
          toDeduct -= take;
        }

        await database.stock_movements.add({
          id: newId(),
          productId: freshProd.id,
          productName: freshProd.name,
          movementType: 'SALE',
          deltaBase: -line.quantityBase,
          balanceAfterBase: nextStock,
          unitCostPaise: freshProd.purchasePricePaise,
          referenceType: 'BILL',
          referenceId: billId,
          referenceNumber: billNumber,
          reason: `POS Sale (${billNumber})`,
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });

        if (nextStock <= freshProd.minStockBase) {
          await database.notifications.add({
            id: newId(),
            title: nextStock <= 0 ? `Out of Stock: ${freshProd.name}` : `Low Stock: ${freshProd.name}`,
            message: `${freshProd.name} crossed minimum threshold during billing (${billNumber}).`,
            severity: nextStock <= 0 ? 'error' : 'warning',
            category: 'LOW_STOCK',
            targetRole: 'STOCK_MANAGER',
            entityId: freshProd.id,
            isRead: false,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      // Update customer Khata & loyalty
      if (customer) {
        const nextBalance = customer.currentBalancePaise + khataPaise;
        const nextPoints = Math.max(0, customer.loyaltyPoints - redeemPts + earnedPoints);

        await database.customers.update(customer.id, {
          currentBalancePaise: nextBalance,
          loyaltyPoints: nextPoints,
          totalSpentPaise: customer.totalSpentPaise + summary.grandTotalPaise,
          billCount: customer.billCount + 1,
          lastVisitAt: ts,
          updatedAt: ts,
        });

        if (khataPaise > 0) {
          await database.customer_ledger.add({
            id: newId(),
            customerId: customer.id,
            entryType: 'CREDIT_SALE',
            amountPaise: khataPaise,
            direction: 'DEBIT',
            balanceAfterPaise: nextBalance,
            billId,
            billNumber,
            notes: `Credit sale on ${billNumber}`,
            performedByUserId: actor.userId,
            performedByName: actor.displayName,
            createdAt: ts,
            updatedAt: ts,
          });
        }

        if (redeemPts > 0) {
          await database.loyalty_transactions.add({
            id: newId(),
            customerId: customer.id,
            billId,
            billNumber,
            type: 'REDEEMED',
            pointsDelta: -redeemPts,
            balanceAfter: Math.max(0, customer.loyaltyPoints - redeemPts),
            notes: `Redeemed on ${billNumber}`,
            createdAt: ts,
            updatedAt: ts,
          });
        }

        if (earnedPoints > 0) {
          await database.loyalty_transactions.add({
            id: newId(),
            customerId: customer.id,
            billId,
            billNumber,
            type: 'EARNED',
            pointsDelta: earnedPoints,
            balanceAfter: nextPoints,
            notes: `Earned on ${billNumber}`,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      if (input.heldBillIdToDelete) {
        await database.held_bills.delete(input.heldBillIdToDelete);
      }

      await recordAuditLog(database, {
        action: 'BILL_COMPLETED',
        entityType: 'bills',
        entityId: billId,
        summary: `Completed bill ${billNumber} for ₹${(summary.grandTotalPaise / 100).toFixed(2)} (${input.paymentMode})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return { bill: createdBill, items: createdItems };
}

export async function holdCurrentBill(
  params: {
    label: string;
    customerId?: string;
    customerName?: string;
    billDiscountType: 'flat' | 'percent';
    billDiscountValue: number;
    items: CartLineInput[];
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<HeldBill> {
  assertPermission(actor, 'pos.hold_resume');
  if (params.items.length === 0) throw new Error('Cart is empty.');

  const ts = nowIso();
  const held: HeldBill = {
    id: newId(),
    holdCode: `HOLD-${Math.floor(1000 + Math.random() * 9000)}`,
    label: params.label.trim() || 'Parked Bill',
    customerId: params.customerId,
    customerName: params.customerName,
    billDiscountType: params.billDiscountType,
    billDiscountValue: params.billDiscountValue,
    notes: params.notes,
    items: params.items,
    heldByUserId: actor.userId,
    heldByName: actor.displayName,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.held_bills.add(held);
  return held;
}

export async function processBillReturn(
  params: {
    billId: string;
    itemsToReturn: Array<{
      billItemId: string;
      quantityBase: number;
      restock: boolean;
    }>;
    refundMode: 'CASH' | 'UPI' | 'KHATA_REVERSAL';
    reason: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<ReturnRecord> {
  assertPermission(actor, 'pos.returns');

  const validItems = params.itemsToReturn.filter((i) => i.quantityBase > 0);
  if (validItems.length === 0) {
    throw new Error('Select at least one item quantity to return.');
  }
  if (!params.reason.trim()) {
    throw new Error('Return reason is required.');
  }

  let createdReturn!: ReturnRecord;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [
      database.bills,
      database.bill_items,
      database.returns,
      database.return_items,
      database.products,
      database.inventory,
      database.stock_movements,
      database.customers,
      database.customer_ledger,
      database.payments,
      database.audit_logs,
    ],
    async () => {
      const bill = await database.bills.get(params.billId);
      if (!bill) throw new Error('Bill not found.');

      const billItems = await database.bill_items.where('billId').equals(bill.id).toArray();
      const itemMap = new Map(billItems.map((bi) => [bi.id, bi]));

      let totalRefundPaise = 0;
      const returnId = newId();
      const returnNumber = `RET-${bill.billNumber.slice(-8)}-${Math.floor(10 + Math.random() * 89)}`;
      const returnItemRows: ReturnItem[] = [];

      for (const req of validItems) {
        const bi = itemMap.get(req.billItemId);
        if (!bi) throw new Error('Bill item not found.');
        const remainingReturnable = bi.quantityBase - bi.returnedQtyBase;
        if (req.quantityBase > remainingReturnable) {
          throw new Error(
            `Cannot return more than remaining quantity for "${bi.productName}".`,
          );
        }

        // Pro-rata refund based on exact line total paid
        const refundPaise = Math.round((bi.lineTotalPaise * req.quantityBase) / bi.quantityBase);
        totalRefundPaise += refundPaise;

        await database.bill_items.update(bi.id, {
          returnedQtyBase: bi.returnedQtyBase + req.quantityBase,
          updatedAt: ts,
        });

        if (req.restock) {
          const prod = await database.products.get(bi.productId);
          if (prod) {
            const nextStock = prod.currentStockBase + req.quantityBase;
            await database.products.update(prod.id, {
              currentStockBase: nextStock,
              updatedAt: ts,
            });
            const inv = await database.inventory.where('productId').equals(prod.id).first();
            if (inv) {
              await database.inventory.update(inv.id, {
                totalStockBase: nextStock,
                availableStockBase: Math.max(0, nextStock - inv.reservedStockBase),
                updatedAt: ts,
              });
            }
            await database.stock_movements.add({
              id: newId(),
              productId: prod.id,
              productName: prod.name,
              movementType: 'RETURN',
              deltaBase: req.quantityBase,
              balanceAfterBase: nextStock,
              unitCostPaise: prod.purchasePricePaise,
              referenceType: 'RETURN',
              referenceId: returnId,
              referenceNumber: returnNumber,
              reason: `Customer return (${params.reason.trim()})`,
              performedByUserId: actor.userId,
              performedByName: actor.displayName,
              createdAt: ts,
              updatedAt: ts,
            });
          }
        }

        returnItemRows.push({
          id: newId(),
          returnId,
          billItemId: bi.id,
          productId: bi.productId,
          productName: bi.productName,
          quantityBase: req.quantityBase,
          refundPaise,
          restocked: req.restock,
          createdAt: ts,
          updatedAt: ts,
        });
      }

      if (params.refundMode === 'KHATA_REVERSAL') {
        if (!bill.customerId) {
          throw new Error('Cannot reverse to Khata on a walk-in bill without customer.');
        }
        const cust = await database.customers.get(bill.customerId);
        if (!cust) throw new Error('Customer not found.');
        const nextBalance = cust.currentBalancePaise - totalRefundPaise;
        await database.customers.update(cust.id, {
          currentBalancePaise: nextBalance,
          updatedAt: ts,
        });
        await database.customer_ledger.add({
          id: newId(),
          customerId: cust.id,
          entryType: 'REFUND',
          amountPaise: totalRefundPaise,
          direction: 'CREDIT',
          balanceAfterPaise: nextBalance,
          billId: bill.id,
          billNumber: bill.billNumber,
          notes: `Return credit (${returnNumber}): ${params.reason.trim()}`,
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });
      } else {
        await database.payments.add({
          id: newId(),
          billId: bill.id,
          billNumber: bill.billNumber,
          customerId: bill.customerId,
          paymentDirection: 'OUTFLOW',
          paymentMode: params.refundMode,
          amountPaise: totalRefundPaise,
          reference: returnNumber,
          collectedByUserId: actor.userId,
          collectedByName: actor.displayName,
          paidAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
      }

      const refreshedItems = await database.bill_items.where('billId').equals(bill.id).toArray();
      const allReturned = refreshedItems.every((ri) => ri.returnedQtyBase >= ri.quantityBase);

      await database.bills.update(bill.id, {
        status: allReturned ? 'FULL_RETURN' : 'PARTIAL_RETURN',
        updatedAt: ts,
      });

      createdReturn = {
        id: returnId,
        returnNumber,
        billId: bill.id,
        billNumber: bill.billNumber,
        customerId: bill.customerId,
        customerName: bill.customerName,
        refundMode: params.refundMode,
        totalRefundPaise,
        reason: params.reason.trim(),
        processedByUserId: actor.userId,
        processedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      };

      await database.returns.add(createdReturn);
      await database.return_items.bulkAdd(returnItemRows);

      await recordAuditLog(database, {
        action: 'BILL_RETURN_PROCESSED',
        entityType: 'returns',
        entityId: returnId,
        summary: `Processed ${returnNumber} on ${bill.billNumber} for ₹${(totalRefundPaise / 100).toFixed(2)} (${params.refundMode})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return createdReturn;
}
