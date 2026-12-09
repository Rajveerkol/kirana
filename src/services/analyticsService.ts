import type {
  Bill,
  BillItem,
  Customer,
  Expense,
  Product,
  ReturnRecord,
  Supplier,
} from '@/db/schema';
import type { Paise } from '@/domain/money';
import { getPriceMultiplierForBaseQty } from '@/domain/units';

export interface DateRangeFilter {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export function isWithinDateRange(isoDateTime: string, range: DateRangeFilter): boolean {
  const day = isoDateTime.slice(0, 10);
  return day >= range.startDate && day <= range.endDate;
}

export interface SalesAnalyticsSummary {
  totalRevenuePaise: Paise;
  totalBills: number;
  avgBillValuePaise: Paise;
  cashSalesPaise: Paise;
  upiSalesPaise: Paise;
  cardSalesPaise: Paise;
  khataSalesPaise: Paise;
  totalReturnsPaise: Paise;
  netSalesPaise: Paise;
  totalTaxPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  taxablePaise: Paise;
  grossCostPaise: Paise;
  grossProfitPaise: Paise;
  totalExpensesPaise: Paise;
  netProfitPaise: Paise;
  hourlyBuckets: Array<{ hourLabel: string; revenueRupees: number; bills: number }>;
  paymentBreakdown: Array<{ mode: string; amountPaise: Paise; amountRupees: number }>;
  topProducts: Array<{
    productId: string;
    productName: string;
    qtyBase: number;
    revenuePaise: Paise;
    profitPaise: Paise;
  }>;
  gstBySlab: Array<{
    gstRatePercent: number;
    taxablePaise: Paise;
    cgstPaise: Paise;
    sgstPaise: Paise;
    igstPaise: Paise;
    totalTaxPaise: Paise;
    totalAmountPaise: Paise;
  }>;
}

export function computeSalesAnalytics(params: {
  bills: Bill[];
  billItems: BillItem[];
  returns: ReturnRecord[];
  expenses: Expense[];
  range: DateRangeFilter;
}): SalesAnalyticsSummary {
  const rangeBills = params.bills.filter((b) => isWithinDateRange(b.billDate, params.range));
  const billIds = new Set(rangeBills.map((b) => b.id));
  const rangeItems = params.billItems.filter((bi) => billIds.has(bi.billId));
  const rangeReturns = params.returns.filter((r) => isWithinDateRange(r.createdAt, params.range));
  const rangeExpenses = params.expenses.filter(
    (e) => e.expenseDate >= params.range.startDate && e.expenseDate <= params.range.endDate,
  );

  let totalRevenuePaise = 0;
  let cashSalesPaise = 0;
  let upiSalesPaise = 0;
  let cardSalesPaise = 0;
  let khataSalesPaise = 0;
  let totalTaxPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let taxablePaise = 0;

  const hourMap = new Map<number, { revenuePaise: number; bills: number }>();
  for (let h = 7; h <= 22; h++) {
    hourMap.set(h, { revenuePaise: 0, bills: 0 });
  }

  for (const bill of rangeBills) {
    totalRevenuePaise += bill.grandTotalPaise;
    cashSalesPaise += bill.paidCashPaise;
    upiSalesPaise += bill.paidUpiPaise;
    cardSalesPaise += bill.paidCardPaise;
    khataSalesPaise += bill.paidKhataPaise;
    totalTaxPaise += bill.totalTaxPaise;
    cgstPaise += bill.cgstPaise;
    sgstPaise += bill.sgstPaise;
    igstPaise += bill.igstPaise;
    taxablePaise += bill.taxablePaise;

    const hr = new Date(bill.billDate).getHours();
    const bucket = hourMap.get(hr) ?? { revenuePaise: 0, bills: 0 };
    bucket.revenuePaise += bill.grandTotalPaise;
    bucket.bills += 1;
    hourMap.set(hr, bucket);
  }

  let grossCostPaise = 0;
  const prodAgg = new Map<
    string,
    { productId: string; productName: string; qtyBase: number; revenuePaise: number; costPaise: number }
  >();
  const slabAgg = new Map<
    number,
    {
      gstRatePercent: number;
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalTaxPaise: number;
      totalAmountPaise: number;
    }
  >();

  for (const item of rangeItems) {
    const netQty = Math.max(0, item.quantityBase - item.returnedQtyBase);
    const mult = getPriceMultiplierForBaseQty(netQty, item.unit);
    const itemCost = Math.round(item.unitPurchasePricePaise * mult);
    const netRevenue =
      item.quantityBase > 0
        ? Math.round((item.lineTotalPaise * netQty) / item.quantityBase)
        : 0;
    grossCostPaise += itemCost;

    const existingProd = prodAgg.get(item.productId) ?? {
      productId: item.productId,
      productName: item.productName,
      qtyBase: 0,
      revenuePaise: 0,
      costPaise: 0,
    };
    existingProd.qtyBase += netQty;
    existingProd.revenuePaise += netRevenue;
    existingProd.costPaise += itemCost;
    prodAgg.set(item.productId, existingProd);

    const slab = slabAgg.get(item.gstRatePercent) ?? {
      gstRatePercent: item.gstRatePercent,
      taxablePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0,
      totalAmountPaise: 0,
    };
    slab.taxablePaise += item.taxablePaise;
    slab.cgstPaise += item.cgstPaise;
    slab.sgstPaise += item.sgstPaise;
    slab.igstPaise += item.igstPaise;
    slab.totalTaxPaise += item.cgstPaise + item.sgstPaise + item.igstPaise;
    slab.totalAmountPaise += item.lineTotalPaise;
    slabAgg.set(item.gstRatePercent, slab);
  }

  const totalReturnsPaise = rangeReturns.reduce((acc, r) => acc + r.totalRefundPaise, 0);
  const netSalesPaise = Math.max(0, totalRevenuePaise - totalReturnsPaise);
  const totalExpensesPaise = rangeExpenses.reduce((acc, e) => acc + e.amountPaise, 0);
  const grossProfitPaise = netSalesPaise - grossCostPaise;
  const netProfitPaise = grossProfitPaise - totalExpensesPaise;

  const hourlyBuckets = Array.from(hourMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hr, val]) => ({
      hourLabel: `${hr > 12 ? hr - 12 : hr}${hr >= 12 ? 'p' : 'a'}`,
      revenueRupees: Math.round(val.revenuePaise / 100),
      bills: val.bills,
    }));

  const paymentBreakdown = [
    { mode: 'Cash', amountPaise: cashSalesPaise, amountRupees: Math.round(cashSalesPaise / 100) },
    { mode: 'UPI', amountPaise: upiSalesPaise, amountRupees: Math.round(upiSalesPaise / 100) },
    { mode: 'Card', amountPaise: cardSalesPaise, amountRupees: Math.round(cardSalesPaise / 100) },
    { mode: 'Khata', amountPaise: khataSalesPaise, amountRupees: Math.round(khataSalesPaise / 100) },
  ].filter((p) => p.amountPaise > 0);

  const topProducts = Array.from(prodAgg.values())
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      qtyBase: p.qtyBase,
      revenuePaise: p.revenuePaise,
      profitPaise: p.revenuePaise - p.costPaise,
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise);

  const gstBySlab = Array.from(slabAgg.values()).sort(
    (a, b) => a.gstRatePercent - b.gstRatePercent,
  );

  return {
    totalRevenuePaise,
    totalBills: rangeBills.length,
    avgBillValuePaise: rangeBills.length > 0 ? Math.round(totalRevenuePaise / rangeBills.length) : 0,
    cashSalesPaise,
    upiSalesPaise,
    cardSalesPaise,
    khataSalesPaise,
    totalReturnsPaise,
    netSalesPaise,
    totalTaxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    taxablePaise,
    grossCostPaise,
    grossProfitPaise,
    totalExpensesPaise,
    netProfitPaise,
    hourlyBuckets,
    paymentBreakdown,
    topProducts,
    gstBySlab,
  };
}

export function computeInventoryValuation(products: Product[]): {
  totalCostValuationPaise: Paise;
  totalRetailValuationPaise: Paise;
  lowStockCount: number;
  outOfStockCount: number;
  activeCount: number;
} {
  let totalCostValuationPaise = 0;
  let totalRetailValuationPaise = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let activeCount = 0;

  for (const p of products) {
    if (!p.isActive) continue;
    activeCount += 1;
    const mult = getPriceMultiplierForBaseQty(p.currentStockBase, p.unit);
    totalCostValuationPaise += Math.round(p.purchasePricePaise * mult);
    totalRetailValuationPaise += Math.round(p.sellingPricePaise * mult);
    if (p.currentStockBase <= 0) {
      outOfStockCount += 1;
    } else if (p.currentStockBase <= p.minStockBase) {
      lowStockCount += 1;
    }
  }

  return {
    totalCostValuationPaise,
    totalRetailValuationPaise,
    lowStockCount,
    outOfStockCount,
    activeCount,
  };
}

export function detectDeadStockProducts(
  products: Product[],
  billItems: BillItem[],
  daysThreshold = 30,
): Product[] {
  const cutoffIso = new Date(Date.now() - daysThreshold * 86400000).toISOString();
  const soldRecently = new Set(
    billItems.filter((bi) => bi.createdAt >= cutoffIso).map((bi) => bi.productId),
  );
  return products.filter(
    (p) => p.isActive && p.currentStockBase > 0 && !soldRecently.has(p.id),
  );
}

export function sumCustomerUdhaar(customers: Customer[]): Paise {
  return customers.reduce((acc, c) => acc + Math.max(0, c.currentBalancePaise), 0);
}

export function sumSupplierDues(suppliers: Supplier[]): Paise {
  return suppliers.reduce((acc, s) => acc + Math.max(0, s.outstandingBalancePaise), 0);
}
